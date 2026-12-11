#!/usr/bin/env node
/*
 * Licensed under the GNU Affero General Public License v3.0.
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 * Additional terms under AGPLv3 Section 7 apply. See ADDITIONAL_TERMS.md.
 */

// Lists the Trials weekly rows (001..181) and the Behemoth each difficulty fights, from YOUR generated hunt tables
// (ParadoxDirector/game-data, see docs/GENERATING_GAME_DATA.md), so you can pick a value for TRIALS_FEATURED_WEEK.
// Also shows which row the rotation features now.
//
//   node scripts/list-trials-weeks.mjs [--data=<folder with the arena tables>] [--filter=<text in the Behemoth name>]

import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const Here = path.dirname(fileURLToPath(import.meta.url));
const Require = createRequire(import.meta.url);
const { GetCurrentTrialsWeek, ParseTrialsRotationMinutes, ParseTrialsFeaturedWeek, TRIALS_ROTATION_ROW_COUNT } =
    Require("../shared/hunt-manifest/index.js");

function Argument(name) {
    const Prefix = `--${name}=`;
    return process.argv.find((value) => value.startsWith(Prefix))?.slice(Prefix.length);
}

const DataDir = path.resolve(Argument("data") ?? process.env.PARADOX_GAME_DATA_DIR ?? path.join(Here, "..", "ParadoxDirector", "game-data"));
const Filter = Argument("filter")?.toLowerCase();
const Tables = [
    { kind: "Easy", file: "arena_easy_matchmaker_hunts.json" },
    { kind: "Hard", file: "arena_hard_matchmaker_hunts.json" },
    { kind: "Elite", file: "arena_elite_matchmaker_hunts.json" },
    { kind: "Hard (1.14.7 table)", file: "arena_hard_matchmaker_hunts_new.json" },
    { kind: "Elite (1.14.7 table)", file: "arena_elite_matchmaker_hunts_new.json" }
].map((table) => ({ ...table, file: path.join(DataDir, table.file) }));

function BehemothOf(row) {
    const Specific = row?.SpecificBehemoth;
    const Name = Specific?.BehemothName && Specific.BehemothName !== "None" ? Specific.BehemothName : undefined;
    const Asset = Specific?.BehemothAsset?.AssetPathName && Specific.BehemothAsset.AssetPathName !== "None"
        ? Specific.BehemothAsset.AssetPathName.split("/").pop().split(".")[0] : undefined;
    return Name ?? Asset ?? "?";
}

const ByWeek = new Map();
let Found = 0;
for (const Table of Tables) {
    if (!fs.existsSync(Table.file)) continue;
    const Rows = JSON.parse(fs.readFileSync(Table.file, "utf8").replace(/^﻿/, ""))?.[0]?.Rows ?? {};
    for (const [Id, Row] of Object.entries(Rows)) {
        const Match = /_(\d{3})$/.exec(Id);
        if (!Match) continue;
        Found += 1;
        const Week = Number(Match[1]);
        if (!ByWeek.has(Week)) ByWeek.set(Week, []);
        ByWeek.get(Week).push(`${Table.kind}: ${BehemothOf(Row)}`);
    }
}
if (Found === 0) {
    console.error(`No numbered Trials rows in ${DataDir}. Generate the hunt tables from your own game first`
        + " (docs/GENERATING_GAME_DATA.md), or pass --data=<folder>.");
    process.exit(1);
}

const Rotation = ParseTrialsRotationMinutes(process.env.TRIALS_ROTATION_MINUTES);
const Featured = ParseTrialsFeaturedWeek(process.env.TRIALS_FEATURED_WEEK);
const Now = Number(GetCurrentTrialsWeek(Date.now(), Rotation, Featured));
for (let Week = 1; Week <= TRIALS_ROTATION_ROW_COUNT; Week += 1) {
    const Fights = ByWeek.get(Week);
    if (!Fights) continue;
    if (Filter && !Fights.some((fight) => fight.toLowerCase().includes(Filter))) continue;
    console.log(`${String(Week).padStart(3, "0")}${Week === Now ? " <- featured now" : ""}\n    ${Fights.join("\n    ")}`);
}
console.log(`\nSet TRIALS_FEATURED_WEEK=<number> on the Backend and the Director to fix one of these (docs/TRIALS_SERVER.md).`);
