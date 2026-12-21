export type UserRole = 'CUSTOMER' | 'SHOP' | 'TRAVELLER' | 'ADMIN';

export type MarketplaceRole = 'CUSTOMER' | 'SHOP' | 'TRAVELLER';

export type UserStatus = 'ACTIVE' | 'SUSPENDED';

export interface UserSession {
  userId: string;
  name: string;
  email: string;
  phone?: string;
  /** Active role used by existing guards; kept equal to activeRole. */
  role: UserRole;
  activeRole: UserRole;
  roles: UserRole[];
  status: UserStatus;
  shopId?: string;
  isKycVerified?: boolean;
  tokenVersion?: number;
}

export interface User {
  _id: string;
  name: string;
  email: string;
  passwordHash: string;
  phone: string;
  role: UserRole;
  activeRole: UserRole;
  roles: UserRole[];
  status: UserStatus;
  shopId?: string;
  tokenVersion: number;
  createdAt: Date;
  updatedAt: Date;
}
