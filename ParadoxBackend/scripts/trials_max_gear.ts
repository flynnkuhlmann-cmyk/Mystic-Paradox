/*
 * Licensed under the GNU Affero General Public License v3.0.
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 * Additional terms under AGPLv3 Section 7 apply. See ADDITIONAL_TERMS.md.
 */

// Trials practice: max one or more accounts with the tester kit (game-data/tester_max_kit.json) from the command line, the same
// run as POST /admin/v1/players/:userId/tester-max, without the admin API, its sign-in or the tester role. For a private server
// whose owner has shell access. Each player must have signed in to the game once (the run needs their character).
//
//   npm run trials:max-gear -- --player=SlayerName --player=friend@example.com --confirm=MAX_GEAR
//
// --player takes a username, an email or a userId. Re-running is safe: progression is never lowered, and a run id is derived
// from the account and the day, so the same day's run is not applied twice.

import crypto from "node:crypto";
import { GetPersistenceLifecycle, GetRepositories } from "../src/persistence";
import type { LauncherAccountRecord } from "../src/persistence";
import { DefaultTesterMaxChecks, DefaultTesterMaxDeps, LoadTesterMaxKit } from "../src/controllers/testerMax";
import { RunTesterMax, TesterMaxKit, TesterMaxRefusal, ValidateTesterMaxKit, TESTER_MAX_KIT_FILE } from "../src/controllers/testerMaxCore";
import { GetOperationsPolicy } from "../src/services/operationsPolicy";

const CONFIRM = "MAX_GEAR";

function Arguments(name: string): string[] {
    const Prefix = `--${name}=`;
    return process.argv.filter((value) => value.startsWith(Prefix)).map((value) => value.slice(Prefix.length).trim()).filter(Boolean);
}

async function FindAccount(selector: string): Promise<LauncherAccountRecord | undefined> {
    const Accounts = GetRepositories().launcherAccounts;
    return (await Accounts.findByUserId(selector))
        ?? (selector.includes("@") ? await Accounts.findByEmail(selector.toLowerCase()) : undefined)
        ?? await Accounts.findByDisplayNameNormalized(selector.toLowerCase());
}

async function main(): Promise<void> {
    const Players = Arguments("player");
    if (Players.length === 0 || Arguments("confirm")[0] !== CONFIRM) {
        throw new Error(`Usage: npm run trials:max-gear -- --player=<username|email|userId> [--player=...] --confirm=${CONFIRM}`);
    }

    const Loaded = LoadTesterMaxKit();
    if (Loaded.problem !== undefined) throw new Error(`game-data/${TESTER_MAX_KIT_FILE}: ${Loaded.problem}`);
    if (Loaded.kit === undefined) {
        throw new Error(`game-data/${TESTER_MAX_KIT_FILE} is missing: copy game-data/tester_max_kit.example.json to it and fill it in`
            + " (docs/TRIALS_SERVER.md).");
    }
    const Checks = DefaultTesterMaxChecks();
    const Problems = ValidateTesterMaxKit(Loaded.kit, Checks);
    if (Problems.length > 0) throw new Error(`The tester kit cannot run:\n  - ${Problems.join("\n  - ")}`);
    const Kit = Loaded.kit as TesterMaxKit;

    const Lifecycle = GetPersistenceLifecycle();
    await Lifecycle.start();
    let Failed = 0;
    try {
        if ((await GetOperationsPolicy()).grantsStopped === true) {
            throw new Error("Item grants are stopped by the emergency switch (operations policy grantsStopped).");
        }
        const Day = new Date().toISOString().slice(0, 10).replace(/-/g, "");
        for (const Selector of Players) {
            const Account = await FindAccount(Selector);
            if (Account === undefined) {
                console.error(`✗ ${Selector}: no launcher account with that username, email or userId`);
                Failed += 1;
                continue;
            }
            const RunId = `cli-trials-${Day}-${crypto.createHash("sha256").update(Account.userId).digest("hex").slice(0, 12)}`;
            try {
                const Report = await RunTesterMax({ userId: Account.userId, runId: RunId, kit: Kit, checks: Checks }, DefaultTesterMaxDeps());
                await GetRepositories().admin.appendAudit({
                    id: crypto.randomUUID(), actorUserId: "cli:trials-max-gear", targetUserId: Account.userId, action: "player.tester_max",
                    oldState: { roles: Account.roles }, newState: { status: Report.status, runId: RunId },
                    reason: `trials max gear run ${RunId}`, ip: "cli", requestId: crypto.randomUUID(), createdAt: new Date().toISOString()
                });
                const Tracks = Report.progression.map((row) => `${row.progressionId} ${row.startProgress}->${row.target} (${row.status})`);
                console.log(`${Report.status === "done" ? "✓" : "!"} ${Account.displayName} (${Account.userId}): ${Report.status}`
                    + (Tracks.length > 0 ? `\n    ${Tracks.join("\n    ")}` : "")
                    + (Report.items !== undefined ? `\n    items: ${Report.items.stacks} stack(s) ${Report.items.status}` : ""));
                if (Report.status !== "done") Failed += 1;
            } catch (error) {
                Failed += 1;
                const Code = error instanceof TesterMaxRefusal ? `${error.code}: ` : "";
                console.error(`✗ ${Account.displayName} (${Account.userId}): ${Code}${error instanceof Error ? error.message : String(error)}`);
            }
        }
    } finally {
        await Lifecycle.stop();
    }
    if (Failed > 0) process.exitCode = 1;
}

main().catch((error) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
});
