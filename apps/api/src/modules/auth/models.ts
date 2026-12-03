import type { Role } from "@tig/contracts";

export type UserRow = {
  _id: string; email: string; name: string; roles: Role[]; status: "pending" | "active";
  passwordHash: string | null; authVersion: number; mfaSecret: string | null;
  privilegedMfaEnrollment: boolean;
  pendingMfaSecret: string | null; pendingMfaExpiresAt: Date | null; createdAt: Date;
};

export type AuthSessionRow = {
  userId: string; authVersion: number; previousRefreshHash: string | null; rotatedAt: Date | null; expiresAt: Date;
};
