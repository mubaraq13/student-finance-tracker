let cachedModels: string[] | null = null;
let cacheTimestamp = 0;
const CACHE_TTL_MS = 30 * 60 * 1000; // 30 menit

export interface GeminiMessage {
  role: "user" | "model";
  parts: Array<
    | { text: string }
    | { inlineData: { mimeType: string; data: string } }
  >;
}

interface CallGeminiOptions {
  contents: GeminiMessage[];
  systemInstruction?: string;
  jsonMode?: boolean;
  temperature?: number;
}

interface GoogleModelItem {
  name?: string;
  supportedGenerationMethods?: string[];
}

const delay = (ms: number) => new Promise((res) => setTimeout(res, ms));

function scoreModel(name: string): number {
  let score = 0;
  const lower = name.toLowerCase();

  // Prioritaskan model Flash (cepat & kuota gratis lebih lega)
  if (lower.includes("flash") && !lower.includes("lite")) score += 60;
  else if (lower.includes("flash") && lower.includes("lite")) score += 55;
  else score += 10;

  // Beri nilai lebih untuk versi terbaru (misal 2.5, 3.0)
  const verMatch = lower.match(/gemini-(\d+(?:\.\d+)?)/);
  if (verMatch) {
    score += parseFloat(verMatch[1]) * 10;
  } else if (lower.includes("latest")) {
    score += 25;
  }

  // Model stabil lebih diprioritaskan daripada preview/snapshot
  if (lower.includes("preview")) score -= 15;
  if (/-\d{2,}/.test(lower)) score -= 5;

  return score;
}

async function getActiveModels(
  apiKey: string
): Promise<{ models: string[]; error?: string }> {
  if (cachedModels && Date.now() - cacheTimestamp < CACHE_TTL_MS) {
    return { models: cachedModels };
  }

  try {
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(
        apiKey
      )}`
    );

    if (!res.ok) {
      const errText = await res.text();
      console.error(`[Gemini ListModels] HTTP ${res.status}:`, errText);
      return {
        models: [],
        error: `API Key atau akses Gemini bermasalah (HTTP ${res.status}): ${errText.slice(
          0,
          180
        )}`,
      };
    }

    const data = await res.json();
    const rawModels: GoogleModelItem[] = Array.isArray(data?.models)
      ? data.models
      : [];

    const excluded = [
      "embedding",
      "imagen",
      "veo",
      "tts",
      "audio",
      "live",
      "aqa",
      "robotics",
      "computer-use",
      "image",
      "deep-research",
      "exp",
      "gemma",
    ];

    const validModels = rawModels
      .filter((m) => {
        const lower = (m.name || "").toLowerCase();
        const methods = m.supportedGenerationMethods || [];
        return (
          lower.includes("gemini-") &&
          methods.includes("generateContent") &&
          !excluded.some((bad) => lower.includes(bad))
        );
      })
      .map((m) => (m.name || "").replace(/^models\//, ""))
      .sort((a, b) => scoreModel(b) - scoreModel(a))
      .slice(0, 6);

    if (validModels.length === 0) {
      return {
        models: [],
        error: "Tidak ada model Gemini aktif yang ditemukan untuk API Key ini.",
      };
    }

    console.log("[Gemini] Model aktif terdeteksi:", validModels);
    cachedModels = validModels;
    cacheTimestamp = Date.now();
    return { models: validModels };
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Gangguan jaringan.";
    return { models: [], error: `Gagal terhubung ke server Google: ${msg}` };
  }
}

export async function callGemini({
  contents,
  systemInstruction,
  jsonMode = false,
  temperature = 0.2,
}: CallGeminiOptions): Promise<{ text?: string; error?: string }> {
  const apiKey = process.env.GEMINI_API_KEY?.trim().replace(/^["']|["']$/g, "");
  if (!apiKey) {
    return {
      error: "GEMINI_API_KEY belum diatur atau kosong di file .env.local.",
    };
  }

  const { models, error: listError } = await getActiveModels(apiKey);
  if (listError || models.length === 0) {
    return { error: listError || "Daftar model Gemini kosong." };
  }

  const body: Record<string, unknown> = {
    contents,
    generationConfig: {
      temperature,
      ...(jsonMode ? { responseMimeType: "application/json" } : {}),
    },
  };

  if (systemInstruction) {
    body.systemInstruction = {
      parts: [{ text: systemInstruction }],
    };
  }

  const attemptErrors: string[] = [];

  for (const model of models) {
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(
      apiKey
    )}`;

    for (let attempt = 1; attempt <= 2; attempt++) {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 15000);

      try {
        const res = await fetch(endpoint, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
          signal: controller.signal,
        });

        clearTimeout(timeoutId);

        if (res.ok) {
          const data = await res.json();
          const text = data?.candidates?.[0]?.content?.parts?.[0]?.text;
          if (text) {
            // Pindahkan model yang sukses ke urutan pertama cache
            cachedModels = [model, ...models.filter((m) => m !== model)];
            return { text };
          }
          attemptErrors.push(`${model} (respons kosong)`);
          break;
        }

        const errText = await res.text();
        console.error(`[Gemini ${model}] HTTP ${res.status}:`, errText);

        // Jika 503 (server sibuk), coba ulang 1x lalu pindah model
        if (res.status === 503 && attempt === 1) {
          await delay(900);
          continue;
        }

        // Jika 429 (limit kuota model ini), langsung lompat ke model cadangan berikutnya
        if (res.status === 429 || res.status === 503 || res.status === 404) {
          attemptErrors.push(`${model} (${res.status})`);
          break;
        }

        // Error otentikasi/request (400/401/403) langsung hentikan dan tampilkan
        return {
          error: `Error Gemini HTTP ${res.status} (${model}): ${errText.slice(
            0,
            180
          )}`,
        };
      } catch (err: unknown) {
        clearTimeout(timeoutId);
        const reason =
          err instanceof Error && err.name === "AbortError"
            ? "timeout"
            : "network error";
        attemptErrors.push(`${model} (${reason})`);
        break;
      }
    }
  }

  // Reset cache supaya request berikutnya bisa scan ulang model aktif
  cachedModels = null;

  return {
    error: `Semua model aktif gagal merespons: ${attemptErrors.join(", ")}.`,
  };
}