/*
 * Licensed under the GNU Affero General Public License v3.0.
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 * Additional terms under AGPLv3 Section 7 apply. See ADDITIONAL_TERMS.md.
 */

// Trials practice: wipe the Trials leaderboards (the won-trial runs the boards are built from), for a private server that wants a
// fresh start, for example after practice runs or when a fixed trial (TRIALS_FEATURED_WEEK) has collected weeks of runs.
//
//   npm run trials:reset-leaderboards -- --current --confirm=RESET_TRIALS_LEADERBOARDS      this week's Easy, Hard and Elite boards
//   npm run trials:reset-leaderboards -- --row=Arena_MatchmakerHunt_Hard_042 --confirm=...  one row's board (repeat --row for more)
//   npm run trials:reset-leaderboards -- --all --confirm=RESET_TRIALS_LEADERBOARDS          every board
//
// Without --confirm it only counts what would be deleted. Titles already paid by the weekly title awards are kept.

import { GetCurrentTrialsWeek, ParseTrialsRotationMinutes } from "../../shared/hunt-manifest";
import { GetPersistenceLifecycle, GetRepositories } from "../src/persistence";
import { TRIALS_BOARD_SCAN } from "../src/controllers/trials";

const CONFIRM = "RESET_TRIALS_LEADERBOARDS";
const ROW = /^Arena_MatchmakerHunt_(?:Easy|Hard|Elite)_\d{3}$/;

function Arguments(name: string): string[] {
    const Prefix = `--${name}=`;
    return process.argv.filter((value) => value.startsWith(Prefix)).map((value) => value.slice(Prefix.length).trim()).filter(Boolean);
}

async function main(): Promise<void> {
    const All = process.argv.includes("--all");
    const Current = process.argv.includes("--current");
    const Rows = Arguments("row");
    if ([All, Current, Rows.length > 0].filter(Boolean).length !== 1) {
        throw new Error("Usage: npm run trials:reset-leaderboards -- (--current | --row=Arena_MatchmakerHunt_Hard_042 [--row=...] | --all)"
            + ` [--confirm=${CONFIRM}]`);
    }
    const Bad = Rows.filter((row) => !ROW.test(row));
    if (Bad.length > 0) throw new Error(`Not a Trials row: ${Bad.join(", ")} (expected Arena_MatchmakerHunt_<Easy|Hard|Elite>_<001..181>)`);

    let Targets: string[] | undefined = Rows;
    if (Current) {
        const Week = GetCurrentTrialsWeek(Date.now(), ParseTrialsRotationMinutes(process.env.TRIALS_ROTATION_MINUTES));
        Targets = ["Easy", "Hard", "Elite"].map((kind) => `Arena_MatchmakerHunt_${kind}_${Week}`);
    }
    if (All) Targets = undefined;
    const Confirmed = Arguments("confirm")[0] === CONFIRM;

    const Lifecycle = GetPersistenceLifecycle();
    await Lifecycle.start();
    try {
        const Runs = GetRepositories().trialsRuns;
        if (!Confirmed) {
            if (Targets === undefined) {
                console.log(`Dry run: --all would delete every Trials run. Add --confirm=${CONFIRM} to delete.`);
            } else {
                for (const Row of Targets) {
                    const Count = (await Runs.listTrial(Row, TRIALS_BOARD_SCAN)).length;
                    console.log(`Dry run: ${Row}: ${Count}${Count >= TRIALS_BOARD_SCAN ? "+" : ""} run record(s)`);
                }
                console.log(`Add --confirm=${CONFIRM} to delete them.`);
            }
            return;
        }
        const Deleted = await Runs.deleteRuns(Targets);
        console.log(`Deleted ${Deleted} Trials run record(s) from ${Targets === undefined ? "every board" : Targets.join(", ")}.`);
    } finally {
        await Lifecycle.stop();
    }
}

main().catch((error) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
});
