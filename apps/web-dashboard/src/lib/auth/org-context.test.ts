import { describe, expect, it } from "vitest";
import { selectActiveMembership, type OrgMembershipSummary } from "./org-context";
import { formatBstClock } from "../utils";

const MEMBERSHIPS: OrgMembershipSummary[] = [
  { orgId: "org-a", orgName: "Dhaka Pulse Media", orgSlug: "dhaka-pulse", role: "OWNER" },
  { orgId: "org-b", orgName: "Chattogram Desk", orgSlug: "ctg-desk", role: "EDITOR" },
];

describe("Active Org Context & BST Formatting", () => {
  it("selects requested org when user is a member and ignores spoofed cross-tenant org cookies", () => {
    expect(selectActiveMembership(MEMBERSHIPS, "org-b")?.orgId).toBe("org-b");
    expect(selectActiveMembership(MEMBERSHIPS, "org-rival-spoofed")?.orgId).toBe("org-a");
    expect(selectActiveMembership(MEMBERSHIPS, undefined)?.orgId).toBe("org-a");
    expect(selectActiveMembership([], "org-a")).toBeNull();
  });

  it("formats timestamps strictly in Asia/Dhaka BST (UTC+6)", () => {
    const label = formatBstClock(new Date("2026-12-20T16:30:45Z"));
    expect(label).toContain("22:30:45");
    expect(label).toContain("BST");
  });
});
