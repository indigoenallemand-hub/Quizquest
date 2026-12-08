/**
 * Imports the "Examen fiches ImmoBase" questions (scripts/data/immobase_examen_fiches.json):
 * one theme per subject, linked to NO quiz so they never show up as chapters,
 * in LE TEST or in the simulator. Each theme's description carries the marker
 * `examen-fiches:<quizId>:<branchKey>` read by lib/fiches-exam.ts.
 *
 * Usage:
 *   npx tsx scripts/add-fiches-exam.ts --quiz=immobase            # dry run
 *   npx tsx scripts/add-fiches-exam.ts --quiz=immobase --execute  # writes
 *   npx tsx scripts/add-fiches-exam.ts --quiz=immobase --replace --execute  # deletes the previous import first
 *   add --variant=difficile for the harder set
 *
 * Refuses to run if the quiz already has fiches themes, unless --replace is
 * given (which also deletes their attempts, by cascade).
 */
import "dotenv/config";
import fs from "node:fs";
import path from "node:path";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { questionInputSchema } from "@/lib/schemas";
import { fichesMarkerPrefix, isFichesBranch } from "@/lib/fiches-exam";

// --variant=difficile: the harder set (scripts/data/immobase_examen_fiches_difficile.json).
const HARD = process.argv.includes("--variant=difficile");

const EXECUTE = process.argv.includes("--execute");
const REPLACE = process.argv.includes("--replace");
const arg = (name: string) => process.argv.find((a) => a.startsWith(`--${name}=`))?.split("=").slice(1).join("=");
const quizQuery = arg("quiz");
const file = arg("file") ?? (HARD ? "scripts/data/immobase_examen_fiches_difficile.json" : "scripts/data/immobase_examen_fiches.json");

const fileSchema = z.object({
  title: z.string(),
  themes: z.array(z.object({ branch: z.string(), title: z.string().min(1), questions: z.array(questionInputSchema).min(1) })),
});

async function main() {
  if (!quizQuery) {
    console.error("Usage: npx tsx scripts/add-fiches-exam.ts --quiz=<titre> [--file=<json>] [--replace] [--execute]");
    process.exitCode = 1;
    return;
  }
  const parsed = fileSchema.safeParse(JSON.parse(fs.readFileSync(path.resolve(file), "utf-8")));
  if (!parsed.success) {
    console.error("Validation échouée :", JSON.stringify(parsed.error.flatten(), null, 2));
    process.exitCode = 1;
    return;
  }
  for (const theme of parsed.data.themes) {
    if (!isFichesBranch(theme.branch)) throw new Error(`Branche inconnue : ${theme.branch}`);
    for (const [i, q] of theme.questions.entries()) {
      if (q.type === "QCM_SIMPLE" && !q.content.propositions.includes(q.content.reponse_correcte)) {
        throw new Error(`${theme.title}, question ${i + 1} : reponse_correcte absente des propositions.`);
      }
    }
  }

  const quizzes = await prisma.quiz.findMany({
    where: { title: { contains: quizQuery, mode: "insensitive" } },
    select: { id: true, title: true, creator: { select: { email: true } } },
  });
  if (quizzes.length !== 1) {
    console.error(`"${quizQuery}" correspond à ${quizzes.length} quiz (1 attendu) :`);
    for (const q of quizzes) console.error(`  - ${q.title} (${q.id}, ${q.creator.email})`);
    process.exitCode = 1;
    return;
  }
  const quiz = quizzes[0];
  const prefix = fichesMarkerPrefix(quiz.id, HARD ? "FICHES_DIFFICILE" : "FICHES");
  const existing = await prisma.theme.findMany({ where: { description: { startsWith: prefix } }, select: { id: true } });

  const total = parsed.data.themes.reduce((s, t) => s + t.questions.length, 0);
  console.log(`Quiz cible : "${quiz.title}" (${quiz.id}, créateur ${quiz.creator.email})`);
  console.log(`Import : ${parsed.data.themes.length} matières, ${total} questions.`);
  for (const t of parsed.data.themes) console.log(`  - [${t.branch}] ${t.title} : ${t.questions.length}`);
  if (existing.length > 0) {
    if (!REPLACE) {
      console.error(`\nLe quiz a déjà ${existing.length} matières d'examen fiches. Relancez avec --replace pour les remplacer.`);
      process.exitCode = 1;
      return;
    }
    console.log(`\n--replace : ${existing.length} matières existantes seront supprimées.`);
  }

  if (!EXECUTE) {
    console.log("\nDry run (par défaut) : rien n'a été écrit en base. Relancez avec --execute pour importer.");
    return;
  }

  await prisma.$transaction(
    async (tx) => {
      if (existing.length > 0) await tx.theme.deleteMany({ where: { id: { in: existing.map((t) => t.id) } } });
      for (const t of parsed.data.themes) {
        const theme = await tx.theme.create({ data: { title: t.title, description: `${prefix}${t.branch}` } });
        await tx.question.createMany({
          data: t.questions.map((q) => ({ themeId: theme.id, type: q.type, content: q.content, section: q.section })),
        });
      }
    },
    { timeout: 60_000 }
  );
  console.log(`\nExamen fiches importé pour "${quiz.title}".`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
