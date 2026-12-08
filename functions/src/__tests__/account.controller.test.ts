// Firestore en memoria: lo justo para comprobar qué queda después de eliminar una cuenta.
type Data = Record<string, unknown>;

let mockStore = new Map<string, Data>();
const mockDeleteUser = jest.fn();

function mockRef(path: string) {
  return {
    path,
    update: async (patch: Data) => mockUpdate(path, patch),
    delete: async () => void mockStore.delete(path),
  };
}

function mockUpdate(path: string, patch: Data) {
  const current = mockStore.get(path);
  if (!current) throw new Error(`No existe ${path}`);
  const next = { ...current };
  for (const [key, value] of Object.entries(patch)) {
    if (value === "__delete__") delete next[key];
    else next[key] = value;
  }
  mockStore.set(path, next);
}

function mockSnapshot(path: string) {
  return { id: path.split("/").pop()!, ref: mockRef(path), data: () => mockStore.get(path) };
}

function mockQuery(matches: (path: string) => boolean) {
  const api = {
    where: (field: string, _op: string, value: unknown) =>
      mockQuery((path) => matches(path) && mockStore.get(path)?.[field] === value),
    select: () => api,
    get: async () => ({ docs: [...mockStore.keys()].filter(matches).map(mockSnapshot) }),
  };
  return api;
}

jest.mock("firebase-admin/firestore", () => ({
  FieldValue: { delete: () => "__delete__" },
  getFirestore: () => ({
    collection: (name: string) => ({
      ...mockQuery((path) => path.startsWith(`${name}/`) && path.split("/").length === 2),
      doc: (id: string) => mockRef(`${name}/${id}`),
    }),
    collectionGroup: (name: string) => mockQuery((path) => path.split("/").slice(-2)[0] === name),
    batch: () => {
      const writes: Array<() => void> = [];
      return {
        update: (ref: { path: string }, patch: Data) => writes.push(() => mockUpdate(ref.path, patch)),
        commit: async () => writes.forEach((write) => write()),
      };
    },
    recursiveDelete: async (ref: { path: string }) => {
      for (const path of [...mockStore.keys()]) {
        if (path === ref.path || path.startsWith(`${ref.path}/`)) mockStore.delete(path);
      }
    },
    runTransaction: async (fn: (tx: unknown) => unknown) =>
      fn({
        get: async (target: { path?: string; get?: () => unknown }) =>
          target.path ? mockSnapshot(target.path) : target.get!(),
        update: (ref: { path: string }, patch: Data) => mockUpdate(ref.path, patch),
      }),
  }),
}));

jest.mock("firebase-admin/auth", () => ({
  getAuth: () => ({ deleteUser: mockDeleteUser }),
}));

jest.mock("firebase-functions/v2/https", () => ({
  HttpsError: class extends Error {
    constructor(public code: string, message: string, public details?: unknown) {
      super(message);
    }
  },
  onCall: (_options: unknown, handler: unknown) => handler,
}));

jest.mock("firebase-functions", () => ({
  logger: { info: jest.fn(), error: jest.fn() },
}));

import { deleteMyAccount } from "../modules/account/account.controller";

const call = deleteMyAccount as unknown as (request: unknown) => Promise<unknown>;
const nowSeconds = () => Math.floor(Date.now() / 1000);
const request = (uid: string, authTime = nowSeconds(), data: unknown = {}) => ({
  data,
  auth: { uid, token: { auth_time: authTime } },
});

beforeEach(() => {
  jest.clearAllMocks();
  mockDeleteUser.mockResolvedValue(undefined);
  mockStore = new Map<string, Data>([
    ["users/me", { role: "passenger", email: "me@example.com" }],
    ["users/me/favorites/f1", { routeId: "r1" }],
    ["users/other", { role: "passenger" }],
    ["users/other/favorites/f2", { routeId: "r2" }],
    ["support_tickets/mine", { createdBy: "me", description: "texto" }],
    ["support_tickets/mine/responses/a", { authorUid: "other" }],
    ["support_tickets/theirs", { createdBy: "other", assignedTo: "me" }],
    ["support_tickets/theirs/responses/b", { authorUid: "me" }],
    ["notifications/n1", { targetUid: "me" }],
    ["notifications/n2", { targetUid: "other", createdBy: "me" }],
    ["buses/b1", { driverUid: "me", updatedByUid: "me", status: "active", isActive: true }],
    ["buses/b2", { driverUid: "other", updatedByUid: "other" }],
    ["bus_timings/t1", { createdBy: "me" }],
    ["audit_logs/l1", { actorUid: "me" }],
  ]);
});

describe("deleteMyAccount", () => {
  it("exige sesión", async () => {
    await expect(call({ data: {} })).rejects.toMatchObject({ code: "unauthenticated" });
    expect(mockDeleteUser).not.toHaveBeenCalled();
  });

  it("exige un inicio de sesión reciente y no borra nada si no lo es", async () => {
    await expect(call(request("me", nowSeconds() - 301))).rejects.toMatchObject({
      code: "failed-precondition",
      details: { reason: "recent-login-required" },
    });
    expect(mockStore.has("users/me")).toBe(true);
    expect(mockDeleteUser).not.toHaveBeenCalled();
  });

  it("borra la cuenta propia y desvincula sus datos", async () => {
    await expect(call(request("me"))).resolves.toEqual({ ok: true });

    expect(mockDeleteUser).toHaveBeenCalledWith("me");
    expect(mockStore.has("users/me")).toBe(false);
    expect(mockStore.has("users/me/favorites/f1")).toBe(false);
    expect(mockStore.has("support_tickets/mine")).toBe(false);
    expect(mockStore.has("support_tickets/mine/responses/a")).toBe(false);
    expect(mockStore.has("notifications/n1")).toBe(false);
    expect(mockStore.get("support_tickets/theirs")).toMatchObject({ assignedTo: null });
    expect(mockStore.get("support_tickets/theirs/responses/b")).toMatchObject({ authorUid: null });
    expect(mockStore.get("notifications/n2")).toMatchObject({ createdBy: null });
    expect(mockStore.get("buses/b1")).toMatchObject({ driverUid: null, isActive: false });
    expect(mockStore.get("bus_timings/t1")).toMatchObject({ createdBy: null });
    expect(mockStore.get("audit_logs/l1")).toMatchObject({ actorUid: null });
  });

  it("ignora un uid enviado por el cliente", async () => {
    await call(request("me", nowSeconds(), { uid: "other" }));

    expect(mockDeleteUser).toHaveBeenCalledTimes(1);
    expect(mockDeleteUser).toHaveBeenCalledWith("me");
    expect(mockStore.has("users/other")).toBe(true);
    expect(mockStore.has("users/other/favorites/f2")).toBe(true);
    expect(mockStore.get("buses/b2")).toMatchObject({ driverUid: "other" });
  });

  it.each([
    ["no hay otro admin", undefined],
    ["el otro admin está desactivado", { role: "admin", isActive: false }],
    ["el otro admin también se está eliminando", { role: "admin", deletionPending: true }],
  ])("no deja el sistema sin admins cuando %s", async (_label, other) => {
    mockStore.set("users/me", { role: "admin" });
    if (other) mockStore.set("users/other", other);

    await expect(call(request("me"))).rejects.toMatchObject({
      code: "failed-precondition",
      details: { reason: "last-admin" },
    });
    expect(mockStore.has("users/me")).toBe(true);
    expect(mockStore.has("support_tickets/mine")).toBe(true);
    expect(mockDeleteUser).not.toHaveBeenCalled();
  });

  it("permite eliminarse a un admin si queda otro", async () => {
    mockStore.set("users/me", { role: "admin" });
    mockStore.set("users/other", { role: "admin" });

    await expect(call(request("me"))).resolves.toEqual({ ok: true });
    expect(mockStore.has("users/me")).toBe(false);
  });

  it("completa la eliminación si la cuenta de Auth ya no existe", async () => {
    mockDeleteUser.mockRejectedValue({ code: "auth/user-not-found" });

    await expect(call(request("me"))).resolves.toEqual({ ok: true });
  });

  it("informa el fallo si Auth no puede borrar la cuenta", async () => {
    mockDeleteUser.mockRejectedValue({ code: "auth/internal-error" });

    await expect(call(request("me"))).rejects.toMatchObject({ code: "internal" });
  });
});
