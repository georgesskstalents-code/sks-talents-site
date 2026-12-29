import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

function notionPage(overrides: { slug: string; status?: string; contentType?: string; title?: string }) {
  return {
    id: "page-1",
    properties: {
      Title: { title: [{ plain_text: overrides.title ?? "Fiche de test" }] },
      Slug: { rich_text: [{ plain_text: overrides.slug }] },
      "Content Type": { select: { name: overrides.contentType ?? "job_role" } },
      Status: { status: { name: overrides.status ?? "Published" } }
    }
  };
}

beforeEach(() => {
  vi.resetModules();
  process.env.NOTION_TOKEN = "test-token";
  process.env.NOTION_SITE_DATABASE_ID = "test-database";
});

afterEach(() => {
  delete process.env.NOTION_TOKEN;
  delete process.env.NOTION_SITE_DATABASE_ID;
  vi.restoreAllMocks();
});

describe("getNotionSiteContentBySlug — resilience aux erreurs transitoires", () => {
  it("rejoue apres un echec reseau isole et retrouve la fiche publiee", async () => {
    const page = notionPage({ slug: "responsable-assurance-sterilite-biotech-pharma" });
    const fetchMock = vi
      .fn()
      .mockRejectedValueOnce(new TypeError("fetch failed"))
      .mockResolvedValueOnce(new Response(JSON.stringify({ results: [page] }), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);

    const mod = await import("./notion");
    const entry = await mod.getNotionSiteContentBySlug(
      "responsable-assurance-sterilite-biotech-pharma",
      "job_role"
    );

    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(entry?.slug).toBe("responsable-assurance-sterilite-biotech-pharma");
    expect(entry?.status).toBe("Published");
  });

  it("rejoue apres un 429 puis reussit", async () => {
    const page = notionPage({ slug: "qualified-person-gmp" });
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(new Response("rate limited", { status: 429 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ results: [page] }), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);

    const mod = await import("./notion");
    const entry = await mod.getNotionSiteContentBySlug("qualified-person-gmp", "job_role");

    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(entry?.slug).toBe("qualified-person-gmp");
  });

  it("abandonne et renvoie null si l'erreur transitoire persiste au-dela des tentatives", async () => {
    const fetchMock = vi.fn().mockRejectedValue(new TypeError("fetch failed"));
    vi.stubGlobal("fetch", fetchMock);

    const mod = await import("./notion");
    const entry = await mod.getNotionSiteContentBySlug("slug-inconnu", "job_role");

    expect(entry).toBeNull();
    expect(fetchMock.mock.calls.length).toBeGreaterThan(1);
  });

  it("ne rejoue pas sur une erreur non transitoire (400)", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response("bad request", { status: 400 }));
    vi.stubGlobal("fetch", fetchMock);

    const mod = await import("./notion");
    const entry = await mod.getNotionSiteContentBySlug("slug-quelconque", "job_role");

    expect(entry).toBeNull();
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
