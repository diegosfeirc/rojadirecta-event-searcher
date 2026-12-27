import { vi } from "vitest";
import type { SourceProvider } from "../../src/domain/SourceProvider.ts";

/**
 * A provider that finds nothing until a test says otherwise. Both methods are
 * Vitest mocks, so a test decides what they return, when, and whether they fail.
 */
export class FakeProvider implements SourceProvider {
  readonly id: string;
  readonly listEvents = vi.fn<SourceProvider["listEvents"]>(() =>
    Promise.resolve([]),
  );
  readonly getStreams = vi.fn<SourceProvider["getStreams"]>(() =>
    Promise.resolve([]),
  );

  constructor(id = "fake") {
    this.id = id;
  }
}
