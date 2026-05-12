const MISTRAL_PROXY_URL = "https://mistral-transcription-proxy.gpt-engineer.workers.dev"
const MISTRAL_API = "https://api.mistral.ai"
export async function transcribe(audioUrl: string) {
  const abortSignal = AbortSignal.timeout(10000);
  try {
    const form = new FormData();
    form.append("file_url", audioUrl);
    form.append("language", "en");
    form.append("model", "voxtral-mini-latest");
    const response = await fetch(`${MISTRAL_API}/v1/audio/transcriptions`, {
      method: "POST",
      body: form,
      headers: {
        "Authorization": `Bearer ${process.env.MISTRAL_TOKEN}`,
      },
      signal: abortSignal,
    });
    if (!response.ok) {
      throw new Error("failed to transcribe: " + response.statusText + " " + await response.text());
    }
    const responseObj = await response.json();
    return responseObj.text;
  } catch (error: any) {
    console.error("error", error);
    throw new Error("failed to transcribe: " + error.message);
  }
}


export async function transcribeStream(audioUrl: string) {
  const abortSignal = AbortSignal.timeout(10000);
  try {
    const form = new FormData();
    form.append("file_url", audioUrl);
    form.append("language", "en");
    form.append("model", "voxtral-mini-latest");
    form.append("stream", "true");
    const response = await fetch(`${MISTRAL_API}/v1/audio/transcriptions`, {
      method: "POST",
      body: form,
      headers: {
        "Authorization": `Bearer ${process.env.MISTRAL_TOKEN}`,
      },
      signal: abortSignal,
    });
    const reader = response.body?.pipeThrough(new TextDecoderStream()).getReader();

    if (!reader) {
      throw new Error("failed to get reader");
    }

    return reader;

  } catch (error: any) {
    console.error("error", error);
    throw new Error("failed to transcribe: " + error.message);
  }
}

export function extractTextDelta(delta: string) {
  if (delta.startsWith("event: ")) {
    return null;
  }
  if (!delta.startsWith("data: ")) {
    return null;
  }
  console.log("delta", delta);
  return delta.slice(6).trim();
}