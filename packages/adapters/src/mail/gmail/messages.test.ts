// CR-139: a Gmail reply counts wherever it sits when the sync reads it, so a
// reply that was archived, filtered or marked as spam still stops follow-ups.
import { describe, expect, it } from "vitest";
import { folderOf } from "./messages.ts";

describe("Gmail folders", () => {
  it("CR-139 counts received mail outside the inbox, and leaves out drafts and chats", () => {
    expect(folderOf(["SENT"])).toBe("sent");
    expect(folderOf(["SENT", "TRASH"])).toBe("sent");
    expect(folderOf(["INBOX", "UNREAD"])).toBe("inbox");
    expect(folderOf(["Label_7"])).toBe("inbox");
    expect(folderOf([])).toBe("inbox");
    expect(folderOf(["SPAM"])).toBe("inbox");
    expect(folderOf(["TRASH"])).toBe("inbox");
    expect(folderOf(["DRAFT"])).toBeNull();
    expect(folderOf(["CHAT"])).toBeNull();
  });
});
