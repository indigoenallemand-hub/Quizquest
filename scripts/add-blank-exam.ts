/**
 * Imports the "Test à blanc" questions (scripts/data/immobase_examen_blanc.json)
 * into one theme linked to NO quiz, whose description `examen-blanc:<quizId>`
 * is read by lib/blank-exam.ts.
 *
 * Usage:
 *   npx tsx scripts/add-blank-exam.ts --quiz=immobase            # dry run
 *   npx tsx scripts/add-blank-exam.ts --quiz=immobase --execute  # writes (replaces a previous import)
 */
import "dotenv/config";
import fs from "node:fs";
import path from "node:path";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { questionInputSchema } from "@/lib/schemas";
import { blankMarker } from "@/lib/blank-exam";

const EXECUTE = process.argv.includes("--execute");
const arg = (name: string) => process.argv.find((a) => a.startsWith(`--${name}=`))?.split("=").slice(1).join("=");
const quizQuery = arg("quiz");
const file = arg("file") ?? "scripts/data/immobase_examen_blanc.json";

const fileSchema = z.object({ title: z.string().min(1), questions: z.array(questionInputSchema).min(1) });

async function main() {
  if (!quizQuery) {
    console.error("Usage: npx tsx scripts/add-blank-exam.ts --quiz=<titre> [--file=<json>] [--execute]");
    process.exitCode = 1;
    return;
  }
  const parsed = fileSchema.safeParse(JSON.parse(fs.readFileSync(path.resolve(file), "utf-8")));
  if (!parsed.success) {
    console.error("Validation échouée :", JSON.stringify(parsed.error.flatten(), null, 2));
    process.exitCode = 1;
    return;
  }
  for (const [i, q] of parsed.data.questions.entries()) {
    if (q.type === "QCM_SIMPLE" && !q.content.propositions.includes(q.content.reponse_correcte)) {
      throw new Error(`Question ${i + 1} : reponse_correcte absente des propositions.`);
    }
  }

  const quizzes = await prisma.quiz.findMany({
    where: { title: { contains: quizQuery, mode: "insensitive" } },
    select: { id: true, title: true },
  });
  if (quizzes.length !== 1) {
    console.error(`"${quizQuery}" correspond à ${quizzes.length} quiz (1 attendu) :`);
    for (const q of quizzes) console.error(`  - ${q.title} (${q.id})`);
    process.exitCode = 1;
    return;
  }
  const quiz = quizzes[0];
  const marker = blankMarker(quiz.id);
  const existing = await prisma.theme.findMany({ where: { description: marker }, select: { id: true } });

  console.log(`Quiz cible : "${quiz.title}" (${quiz.id})`);
  console.log(`Import : "${parsed.data.title}", ${parsed.data.questions.length} questions.`);
  if (existing.length > 0) console.log(`${existing.length} test(s) à blanc existant(s) seront remplacés.`);
  if (!EXECUTE) {
    console.log("\nDry run (par défaut) : rien n'a été écrit en base. Relancez avec --execute pour importer.");
    return;
  }

  await prisma.$transaction(async (tx) => {
    if (existing.length > 0) await tx.theme.deleteMany({ where: { id: { in: existing.map((t) => t.id) } } });
    const theme = await tx.theme.create({ data: { title: parsed.data.title, description: marker } });
    await tx.question.createMany({
      data: parsed.data.questions.map((q) => ({ themeId: theme.id, type: q.type, content: q.content, section: q.section })),
    });
  });
  console.log(`\nTest à blanc importé pour "${quiz.title}".`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
