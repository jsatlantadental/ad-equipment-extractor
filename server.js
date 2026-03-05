import express from "express";
import multer from "multer";
import cors from "cors";
import fs from "fs";
import OpenAI from "openai";

const app = express();
app.use(cors());
const upload = multer({ dest: "uploads/" });

app.get("/api/ping", (req, res) => res.json({ ok: true }));

app.post("/api/extract", upload.array("images", 20), async (req, res) => {
  try {
    const apiKey = process.env.OPENAI_API_KEY;
    if (!apiKey) return res.status(400).json({ error: "Missing OPENAI_API_KEY" });

    const client = new OpenAI({ apiKey });
    const files = req.files || [];
    if (!files.length) return res.status(400).json({ error: "No images uploaded" });

    const content = [
      {
        type: "input_text",
        text:
`Extract dental equipment details from each image. Prefer reading labels/data plates.

Return STRICT JSON ONLY as an array of objects with keys:
category, equipment_type, manufacturer, model, serial, install_year, confidence, notes, source_photo_name

category must be one of: Sterilization, Mechanical, Operatory, Imaging, Digital, IT, Other
equipment_type should prefer:
Sterilizer / Autoclave, Ultrasonic Cleaner, Instrument Washer, Compressor, Vacuum Pump, Dental Chair,
Delivery Unit, Operatory Light, X-ray Sensor, Pano / CBCT, Intraoral Scanner, Milling Unit, Handpiece,
Computer / Workstation, Server / Network, Other

If year not visible, leave install_year blank and explain in notes.
confidence: 0 to 1.
No extra keys. JSON only.`
      }
    ];

    for (const f of files) {
      const b64 = fs.readFileSync(f.path).toString("base64");
      const mime = (f.originalname || "").toLowerCase().endsWith(".png") ? "image/png" : "image/jpeg";
      content.push({ type: "input_image", image_url: `data:${mime};base64,${b64}`, detail: "high" });
      content.push({ type: "input_text", text: `Filename: ${f.originalname}` });
    }

    const response = await client.responses.create({
      model: "gpt-4.1-mini",
      input: [{ role: "user", content }]
    });

    // Pull text output
    let text = "";
    for (const item of (response.output || [])) {
      if (item.type === "message") {
        for (const part of (item.content || [])) {
          if (part.type === "output_text") text += part.text;
        }
      } else if (item.type === "output_text") text += item.text;
    }

    let items;
    try { items = JSON.parse(text); }
    catch { return res.status(500).json({ error: "Model did not return valid JSON", raw: text }); }

    res.json({ items });
  } catch (e) {
    res.status(500).json({ error: String(e?.message || e) });
  } finally {
    (req.files || []).forEach(f => { try { fs.unlinkSync(f.path); } catch {} });
  }
});

const port = process.env.PORT || 10000;
app.listen(port, () => console.log(`Extractor running on ${port}`));
