import { test, expect } from "@playwright/test";

test.describe("Outreach Bot Leads - Auth & Security Boundaries", () => {
  test("unauthenticated /outreach redirects to /login", async ({ page }) => {
    await page.goto("/outreach");
    await expect(page).toHaveURL(/.*\/login/);
    await expect(page.getByText("Owner Access Verification")).toBeVisible();
  });

  test("unauthenticated /api/outreach/leads requests fail closed (redirect to /login or 401/403)", async ({
    request,
  }) => {
    const assertProtected = (status: number, location?: string) => {
      if (status === 307 || status === 302) {
        expect(location || "").toMatch(/\/login/);
      } else {
        expect([401, 403]).toContain(status);
      }
    };

    const listRes = await request.get("/api/outreach/leads", { maxRedirects: 0 });
    assertProtected(listRes.status(), listRes.headers()["location"]);

    const detailRes = await request.get("/api/outreach/leads/07a6d7ed-d9ce-4346-b83a-4be6f4a30a10", {
      maxRedirects: 0,
    });
    assertProtected(detailRes.status(), detailRes.headers()["location"]);

    const patchRes = await request.patch("/api/outreach/leads/07a6d7ed-d9ce-4346-b83a-4be6f4a30a10", {
      data: { approved_text: "unauthorized edit" },
      maxRedirects: 0,
    });
    assertProtected(patchRes.status(), patchRes.headers()["location"]);

    const transitionRes = await request.post(
      "/api/outreach/leads/07a6d7ed-d9ce-4346-b83a-4be6f4a30a10/transition",
      {
        data: { to_state: "approved" },
        maxRedirects: 0,
      }
    );
    assertProtected(transitionRes.status(), transitionRes.headers()["location"]);

    const resumeRes = await request.get(
      "/api/outreach/leads/07a6d7ed-d9ce-4346-b83a-4be6f4a30a10/resume",
      { maxRedirects: 0 }
    );
    assertProtected(resumeRes.status(), resumeRes.headers()["location"]);
  });
});
