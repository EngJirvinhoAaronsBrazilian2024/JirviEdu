import express from "express";
import path from "path";
import { createServer as createViteServer } from "vite";
import { GoogleGenAI } from "@google/genai";
import dotenv from "dotenv";

dotenv.config();

async function startServer() {
  const app = express();
  const PORT = Number(process.env.PORT) || 3000;

  app.disable("x-powered-by");
  app.use((_req, res, next) => {
    res.setHeader("X-Content-Type-Options", "nosniff");
    next();
  });
  app.use(express.json({ limit: "1mb" }));

  app.get("/api/health", (_req, res) => {
    res.json({ status: "ok" });
  });

  // AI Summarize Announcement
  app.post("/api/summarize", async (req, res) => {
    try {
      const { text } = req.body ?? {};
      if (typeof text !== "string" || !text.trim() || text.length > 20000) {
        return res.status(400).json({ error: "Invalid announcement text" });
      }
      if (!process.env.GEMINI_API_KEY) {
        return res.status(500).json({ error: "Gemini API key not configured" });
      }
      
      const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
      const response = await ai.models.generateContent({
        model: "gemini-3.1-pro-preview",
        contents: `Summarize the following announcement into a short 1-sentence TL;DR: \n\n${text}`,
      });
      
      res.json({ summary: response.text });
    } catch (error) {
      console.error("Summarize error:", error);
      res.status(500).json({ error: "Failed to summarize" });
    }
  });

  // AI Grading Assistant
  app.post("/api/feedback", async (req, res) => {
    try {
      const { assignmentTitle, studentSubmission } = req.body ?? {};
      if (
        typeof assignmentTitle !== "string" ||
        !assignmentTitle.trim() ||
        assignmentTitle.length > 500 ||
        typeof studentSubmission !== "string" ||
        !studentSubmission.trim() ||
        studentSubmission.length > 50000
      ) {
        return res.status(400).json({ error: "Invalid assignment or submission payload" });
      }
      if (!process.env.GEMINI_API_KEY) {
        return res.status(500).json({ error: "Gemini API key not configured" });
      }
      
      const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
      const response = await ai.models.generateContent({
        model: "gemini-3.1-pro-preview",
        contents: `Act as a helpful teacher grading an assignment titled "${assignmentTitle}". 
Provide constructive feedback for the following student submission. Keep it concise (2-3 sentences), encouraging, and actionable.

Student Submission:
${studentSubmission}`,
      });
      
      res.json({ feedback: response.text });
    } catch (error) {
      console.error("Feedback error:", error);
      res.status(500).json({ error: "Failed to generate feedback" });
    }
  });

  app.use("/api/*", (_req, res) => {
    res.status(404).json({ error: "API route not found" });
  });

  // Vite middleware for development
  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Server running on http://localhost:${PORT}`);
  });
}

startServer();
