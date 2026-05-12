import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { transcribe, transcribeStream } from "./transcribe.js";
import { extractTextDelta } from "./transcribe.js";
import { finished } from "stream/promises";

export type Handler = (req: IncomingMessage, res: ServerResponse) => void | Promise<void>;

export class HttpError extends Error {
  public readonly status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export function createApp(): { handler: Handler } {
  const handler: Handler = async (req, res) => {
    if (req.method === "GET" && req.url === "/health") {
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ status: "ok" }));
      return;
    }

    if (req.method === "GET" && req.url === "/hello") {
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ message: "hello, world" }));
      return;
    }
    console.log("req.url", req.url);
    if (req.method === "POST" && req.url && req.url === ("/transcribe")) {
      const rawBody = await readBody(req);
      const body = JSON.parse(rawBody);
      const audioUrl = body.audio_url;
      if (!audioUrl) {
        res.writeHead(400, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ error: "audioUrl is required" }));
        return;
      }
      console.log("audioUrl", audioUrl);
      try {
        const transcription = await transcribe(audioUrl);
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ transcription }));
        return;
      } catch (error) {
        console.error("error", error);
        res.writeHead(500, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ error: "failed to transcribe" }));
        return;
      }
    }

    if (req.method === "POST" && req.url && req.url.startsWith("/transcribe-stream")) {
      const rawBody = await readBody(req);
      const body = JSON.parse(rawBody);
      const audioUrl = body.audio_url;
      if (!audioUrl) {
        res.writeHead(400, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ error: "audioUrl is required" }));
        return;
      }
      console.log("audioUrl", audioUrl);
      try {
        const transcriptionReader = await transcribeStream(audioUrl);
        res.writeHead(200, {
          "Content-Type": "text/event-stream",
          "Cache-Control": "no-cache, no-transform",
          "Connection": "keep-alive",
          "X-Accel-Buffering": "no", // disables proxy buffering (nginx, etc.)
        });
        res.flushHeaders();
        let streamChunk = "";
        while (true) {
          const { done, value } = await transcriptionReader.read();
          if (done) break;
          if (value.startsWith("event: ")) {
            if (streamChunk.length > 0) {
              const textDelta = JSON.parse(streamChunk);
              res.write(`data: ${textDelta.text ?? ""}\n\n`);
              streamChunk = "";
            }
            const event = value.slice(6).trim();
            if (event === "transcription.done") {
              break;
            }
            console.log("event: ", value);
            continue;
          }

          if (value.startsWith("data: ")) {
            console.log("trimmed data: ", value.slice(6).trim());
            streamChunk += value.slice(6).trim();
            continue;
          }
          streamChunk += value;
          console.log("value", value);
          continue;
        }
        res.write("data: [DONE]\n\n");

        res.end();

        await finished(res);
        return;
      } catch (error) {
        console.error("error", error);
        res.writeHead(500, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ error: "failed to transcribe" }));
        return;
      }
    }

    res.writeHead(404, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ error: "not found" }));
  };

  return { handler };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const port = Number(process.env.PORT ?? 3000);
  const { handler } = createApp();
  createServer(handler).listen(port, () => {
    console.log(`listening on http://localhost:${port}`);
  });
}


async function readBody(req: IncomingMessage): Promise<string> {
  const chunks: Uint8Array[] = [];
  try {
    for await (const chunk of req) {
      chunks.push(chunk);
    }
    return Buffer.concat(chunks).toString("utf-8");
  } catch (error) {
    console.error("error", error);
    throw new HttpError(500, "failed to read body");
  }
}
