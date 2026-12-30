import { FnsFixture, type FnsEmptyListMode } from "../src/fns-fixture.ts";
import { FnsClient, validateFnsConfig } from "../src/fns-client.ts";
import { FnsSyncCoordinator } from "../src/fns-sync.ts";
import type { Candidate, Principal } from "../src/types.ts";
import {
  FIXTURE_VAULT,
  approveCleanCandidates,
  createTestContext,
  principal,
  type TestContext
} from "./helpers.ts";

export interface FnsTestContext extends TestContext {
  fixture: FnsFixture;
  client: FnsClient;
  sync: FnsSyncCoordinator;
  close: () => Promise<void>;
}

export async function createFnsTestContext(options: {
  pageSize?: number;
  loadFixture?: boolean;
  maxAttachmentBytes?: number;
  emptyListMode?: FnsEmptyListMode;
} = {}): Promise<FnsTestContext> {
  const fixture = new FnsFixture({ emptyListMode: options.emptyListMode });
  if (options.loadFixture !== false) {
    fixture.loadDirectory(FIXTURE_VAULT);
  }
  await fixture.start();
  const ctx = await createTestContext();
  const client = new FnsClient(
    validateFnsConfig({
      baseUrl: fixture.url,
      vault: fixture.vault,
      token: fixture.token,
      pageSize: options.pageSize ?? 5,
      maxAttachmentBytes: options.maxAttachmentBytes
    })
  );
  const sync = new FnsSyncCoordinator(ctx.service, client, { clock: ctx.clock.clock });
  return {
    ...ctx,
    fixture,
    client,
    sync,
    close: async () => {
      await fixture.close();
      ctx.cleanup();
    }
  };
}

export async function approveAllClean(service: TestContext["service"], actor?: Principal): Promise<Candidate[]> {
  const outcome = await approveCleanCandidates(service, actor ?? principal("admin-reviewer"));
  return outcome.approved;
}

export function keyOf(value: string): string {
  return value.trim().toLowerCase();
}
