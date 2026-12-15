import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { App } from "../App";
import { AuthProvider } from "../auth";
import { I18nProvider } from "../i18n";

const ME = {
  user: { id: "1", email: "a@a.com", role: "user", planId: "free" },
  profile: { displayName: "Ana", locale: "pt-BR", country: "BR", experience: "beginner", niches: ["saas"], channels: ["blog"], hasWebsite: true, wantsRecurring: true, acceptsPaidTraffic: false, onboarded: true },
};
const SESSIONS = [
  { id: "aaaaaaaaaaaaaaaa", device: "Chrome · Windows", createdAt: 1, lastSeenAt: 1700000000000, current: true },
  { id: "bbbbbbbbbbbbbbbb", device: "Safari · iOS", createdAt: 1, lastSeenAt: 1700000000000, current: false },
];

function setup(requests: unknown[] = []) {
  const fn = vi.fn(async (url: string, init?: RequestInit) => {
    let body: unknown = { ok: true };
    let status = 200;
    if (url === "/api/me") body = ME;
    else if (url === "/api/me/sessions") body = { items: SESSIONS };
    else if (url === "/api/me/privacy-requests" && init?.method === "POST") { status = 201; body = { ok: true, id: "abcdef1234567890", dueAt: 1 }; }
    else if (url === "/api/me/privacy-requests") body = { items: requests, deadlineDays: 15 };
    return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
  });
  vi.stubGlobal("fetch", fn);
  return fn;
}
const renderAt = () =>
  render(
    <I18nProvider initial="pt-BR">
      <AuthProvider>
        <MemoryRouter initialEntries={["/settings"]}>
          <App />
        </MemoryRouter>
      </AuthProvider>
    </I18nProvider>,
  );

describe("Configurações: segurança e privacidade", () => {
  beforeEach(() => vi.unstubAllGlobals());
  afterEach(() => vi.unstubAllGlobals());

  it("lista os aparelhos, marca o atual e encerra outro", async () => {
    const fn = setup();
    renderAt();
    expect(await screen.findByText("Chrome · Windows")).toBeInTheDocument();
    expect(screen.getByText("Este aparelho")).toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: "Encerrar" })).toHaveLength(1); // a sessão atual não tem botão
    await userEvent.setup().click(screen.getByRole("button", { name: "Encerrar" }));
    await waitFor(() => expect(fn.mock.calls.some(([u, i]) => u === "/api/me/sessions/bbbbbbbbbbbbbbbb" && (i as RequestInit).method === "DELETE")).toBe(true));
    expect(await screen.findByText("Sessão encerrada.")).toBeInTheDocument();
  });

  it("encerra todas as outras sessões", async () => {
    const fn = setup();
    renderAt();
    await userEvent.setup().click(await screen.findByRole("button", { name: "Encerrar todas as outras sessões" }));
    await waitFor(() => expect(fn.mock.calls.some(([u, i]) => u === "/api/me/sessions/revoke-others" && (i as RequestInit).method === "POST")).toBe(true));
  });

  it("abre um pedido de titular e mostra o protocolo", async () => {
    const fn = setup();
    renderAt();
    const user = userEvent.setup();
    await user.selectOptions(await screen.findByLabelText("Tipo de pedido"), "correction");
    await user.type(screen.getByLabelText("Detalhes (opcional)"), "Meu nome está errado");
    await user.click(screen.getByRole("button", { name: "Abrir pedido" }));
    expect(await screen.findByText("Pedido registrado. Protocolo: ABCDEF12")).toBeInTheDocument();
    const post = fn.mock.calls.find(([u, i]) => u === "/api/me/privacy-requests" && (i as RequestInit | undefined)?.method === "POST")!;
    expect(JSON.parse((post[1] as RequestInit).body as string)).toEqual({ kind: "correction", message: "Meu nome está errado" });
  });

  it("mostra o histórico com status e a resposta", async () => {
    setup([{ id: "11112222-aaaa", kind: "access", message: null, status: "resolved", createdAt: 1, dueAt: 1700000000000, resolvedAt: 2, resolution: "Dados enviados." }]);
    renderAt();
    expect(await screen.findByText(/Confirmar e acessar meus dados · Respondido/)).toBeInTheDocument();
    expect(screen.getByText("Dados enviados.")).toBeInTheDocument();
  });
});
