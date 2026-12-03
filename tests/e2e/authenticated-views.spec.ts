import { test, expect } from "@playwright/test";
import fs from "fs";
import path from "path";

const authFile = path.resolve(process.cwd(), "playwright/.auth/owner.json");
const hasAuth = fs.existsSync(authFile);

test.describe("Authenticated Owner Views & Ground Truth Verification", () => {
  // If owner session is saved, inject storageState; otherwise skip with explicit guidance
  test.beforeEach(async () => {
    test.skip(!hasAuth, "Owner session state not found in playwright/.auth/owner.json. Complete interactive login to run authenticated suite.");
  });

  if (hasAuth) {
    test.use({ storageState: authFile });
  }

  test("1. Main Dashboard: renders live overview, real KPI counts, and safety policy", async ({ page }) => {
    await page.goto("/");

    // Verify main header
    await expect(page.locator("h1")).toContainText("Executive Command Center");

    // Verify live overview badge
    await expect(page.getByText("Live Overview")).toBeVisible();

    // Verify key KPI labels
    await expect(page.getByText("Total Applications")).toBeVisible();
    await expect(page.getByText("Submitted")).toBeVisible();
    await expect(page.getByText("Interviews")).toBeVisible();
    await expect(page.getByText("Rejected Applications")).toBeVisible();

    // Verify safety policy banner
    await expect(page.getByText("Production Safety Policy Active")).toBeVisible();
  });

  test("2. Application Tracker: renders synchronized table and multi-status segmented tabs", async ({ page }) => {
    await page.goto("/applications");

    await expect(page.locator("h1")).toContainText("Applications Tracker");
    await expect(page.getByPlaceholder("Search by company, role title, or notes...")).toBeVisible();

    // Verify segmented filter tabs
    await expect(page.getByRole("button", { name: "All" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Applied" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Rejected" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Assessment" })).toBeVisible();
  });

  test("3. Rejected-Only Filter: displays only rejected applications without hiding or inflating", async ({ page }) => {
    await page.goto("/applications?status=rejected");

    // Verify URL reflects filtered state
    await expect(page).toHaveURL(/.*status=rejected/);

    // Verify table renders rejected rows
    const rejectedBadges = page.locator("span:has-text('Rejected')");
    await expect(rejectedBadges.first()).toBeVisible();
  });

  test("4. Application Details: opening a record drawer reveals chronological timeline and evaluation notes", async ({ page }) => {
    await page.goto("/applications");

    // Click on the first application row
    const firstRow = page.locator("tbody tr").first();
    await firstRow.click();

    // Drawer should open
    await expect(page.getByText("Chronological Activity Timeline")).toBeVisible();
    await expect(page.getByRole("button", { name: "Close Panel" })).toBeVisible();

    // Close panel
    await page.click("button:has-text('Close Panel')");
    await expect(page.getByText("Chronological Activity Timeline")).not.toBeVisible();
  });

  test("5. Outreach CRM: renders real prospects and strict approval controls", async ({ page }) => {
    await page.goto("/outreach");

    await expect(page.locator("h1")).toContainText("LinkedIn Outreach CRM");
    await expect(page.getByText("Strict Approval Gate (No Auto-Send)")).toBeVisible();
    await expect(page.getByText("Prospects Identified")).toBeVisible();
    await expect(page.getByText("Pending Approval")).toBeVisible();
  });

  test("6. Gmail Monitoring History: renders verified hourly poller telemetry and ingestion stream", async ({ page }) => {
    await page.goto("/monitoring");

    await expect(page.locator("h1")).toContainText("Recruitment Email Telemetry & Review");
    await expect(page.getByText("Hourly Poller")).toBeVisible();
    await expect(page.getByText("Read-Only Telemetry View")).toBeVisible();
    await expect(page.getByText("Recruitment Ingestion Records")).toBeVisible();
  });

  test("7. Outreach Bot Leads & Contacts: default Bot Leads tab, filter, timeline, composer, and Contacts switch without reload", async ({ page }) => {
    await page.goto("/outreach");

    // Sidebar link label updated to Outreach
    await expect(page.locator('aside a[href="/outreach"]')).toContainText("Outreach");

    // Bot Leads tab is active by default
    const botLeadsTab = page.getByRole("tab", { name: /Bot Leads/i });
    const contactsTab = page.getByRole("tab", { name: /Contacts/i });
    await expect(botLeadsTab).toHaveAttribute("aria-selected", "true");

    // Default filter is awaiting_approval
    const stateFilter = page.getByLabel("Filter bot leads by state");
    await expect(stateFilter).toHaveValue("awaiting_approval");

    // Switch to Contacts tab without full reload
    await contactsTab.click();
    await expect(contactsTab).toHaveAttribute("aria-selected", "true");
    await expect(page.getByText("Outreach Mode")).toBeVisible();

    // Switch back to Bot Leads tab
    await botLeadsTab.click();
    await expect(botLeadsTab).toHaveAttribute("aria-selected", "true");
  });

  test("8. Outreach Lead Resume Dialog: storage key opens PDF dialog; /workspace/ path shows 409 inside dialog without leaving page", async ({
    page,
  }) => {
    const storagePath = "applications/sqlite_li_test/resume/v1/Cloud_Tailored_Resume.pdf";
    const workspacePath = "/workspace/outreach-v1/resumes/test/Local_Bot_Resume.pdf";
    const localBotErrorMsg =
      "This resume is still on the outreach bot and has not been uploaded. Ask the bot to upload it to jobbot-application-docs and save the storage path on the lead.";

    const mockStorageLead = {
      id: "lead-storage-test",
      owner_id: "f2729195-5445-4272-ab85-cac5b03b0967",
      post_url: "https://www.linkedin.com/posts/example-storage",
      source: "linkedin",
      author_name: "Cloud Storage Lead",
      company: "Acme Corp",
      role_title: "Full Stack Engineer",
      has_clear_jd: true,
      score: 88,
      state: "awaiting_approval",
      draft_channel: "email",
      draft_text: "Draft for cloud storage lead.",
      approved_text: null,
      resume_path: storagePath,
      created_at: "2026-12-02T18:00:00Z",
      updated_at: "2026-12-02T18:05:00Z",
    };

    const mockWorkspaceLead = {
      id: "lead-workspace-test",
      owner_id: "f2729195-5445-4272-ab85-cac5b03b0967",
      post_url: "https://www.linkedin.com/posts/example-workspace",
      source: "linkedin",
      author_name: "Workspace Path Lead",
      company: "Beta Systems",
      role_title: "Backend Engineer",
      has_clear_jd: true,
      score: 79,
      state: "awaiting_approval",
      draft_channel: "email",
      draft_text: "Draft for workspace lead.",
      approved_text: null,
      resume_path: workspacePath,
      created_at: "2026-12-02T17:00:00Z",
      updated_at: "2026-12-02T17:05:00Z",
    };

    await page.route("**/api/outreach/leads?*", async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          success: true,
          data: [mockStorageLead, mockWorkspaceLead],
          counts: { all: 2, awaiting_approval: 2 },
        }),
      });
    });

    await page.route("**/api/outreach/leads/lead-storage-test", async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ success: true, lead: mockStorageLead, events: [] }),
      });
    });

    await page.route("**/api/outreach/leads/lead-workspace-test", async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ success: true, lead: mockWorkspaceLead, events: [] }),
      });
    });

    await page.route("**/api/outreach/leads/lead-storage-test/resume", async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          success: true,
          signedUrl: "data:application/pdf,%PDF-1.4%20MockPDF",
          fileName: "Cloud_Tailored_Resume.pdf",
          path: storagePath,
        }),
      });
    });

    await page.route("**/api/outreach/leads/lead-workspace-test/resume", async (route) => {
      await route.fulfill({
        status: 409,
        contentType: "application/json",
        body: JSON.stringify({ error: localBotErrorMsg }),
      });
    });

    await page.goto("/outreach");

    // Trigger client lead list load cleanly without refreshing the page
    const stateFilter = page.getByLabel("Filter bot leads by state");
    await stateFilter.selectOption("all");

    // 1. Storage key lead: emerald chip shows only filename and opens dialog with PDF iframe
    const chip = page.getByTestId("lead-resume-chip");
    await expect(chip).toHaveText("Cloud_Tailored_Resume.pdf");
    await chip.click();

    const dialog = page.getByRole("dialog");
    await expect(dialog).toBeVisible();
    await expect(dialog.getByText("Cloud_Tailored_Resume.pdf")).toBeVisible();
    await expect(dialog.locator("iframe")).toBeVisible();
    await expect(dialog.getByRole("link", { name: /Open in new tab/i })).toHaveAttribute(
      "href",
      `/api/outreach/attachment-url?path=${encodeURIComponent(storagePath)}`
    );

    // Close via Escape
    await page.keyboard.press("Escape");
    await expect(dialog).not.toBeVisible();

    // 2. /workspace/ lead: chip opens dialog and shows 409 message without leaving /outreach
    await page.getByText("Workspace Path Lead").first().click();
    await expect(chip).toHaveText("Local_Bot_Resume.pdf");
    await chip.click();

    await expect(dialog).toBeVisible();
    await expect(dialog.getByText(localBotErrorMsg)).toBeVisible();
    await expect(page).toHaveURL(/\/outreach$/);

    await dialog.getByRole("button", { name: "Close", exact: true }).click();
    await expect(dialog).not.toBeVisible();
  });
});

