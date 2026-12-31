import type { ApiSuccessResponse, Product } from "@/types/product";
import type {
  AuthUser,
  LoginCredentials,
  RegisterStartPayload,
  RegisterStartResult,
  RegisterVerifyPayload,
  UserRole,
} from "@/types/auth";

export const REQUIRED_CSRF_HEADER_NAME = "x-requested-with";
export const REQUIRED_CSRF_HEADER_VALUE = "nutrigram";

export class ApiClientError extends Error {
  status: number;
  code?: string;

  constructor(message: string, status = 0, code?: string) {
    super(message);
    this.name = "ApiClientError";
    this.status = status;
    this.code = code;
  }
}

function isUserRole(value: unknown): value is UserRole {
  return value === "customer" || value === "admin";
}

export function isValidAuthUser(value: unknown): value is AuthUser {
  if (!value || typeof value !== "object") {
    return false;
  }
  const candidate = value as Partial<AuthUser>;
  if (!isUserRole(candidate.role)) {
    return false;
  }
  if (
    candidate.name !== undefined &&
    candidate.name !== null &&
    typeof candidate.name !== "string"
  ) {
    return false;
  }
  if (
    candidate.email !== undefined &&
    candidate.email !== null &&
    typeof candidate.email !== "string"
  ) {
    return false;
  }
  if (
    candidate.phone !== undefined &&
    candidate.phone !== null &&
    typeof candidate.phone !== "string"
  ) {
    return false;
  }
  if (
    candidate.avatarUrl !== undefined &&
    candidate.avatarUrl !== null &&
    typeof candidate.avatarUrl !== "string"
  ) {
    return false;
  }
  return true;
}

function mapSafeAuthErrorMessage(
  status: number,
  backendMessage?: string,
  backendCode?: string
): string {
  if (status === 401 || backendCode === "INVALID_CREDENTIALS") {
    return "Invalid details or code";
  }
  if (status === 409 || backendCode === "ACCOUNT_EXISTS" || backendCode === "ACCOUNT_CONFLICT") {
    return "Account already exists. Please log in.";
  }
  if (status === 400 && backendCode === "INVALID_SIGNUP_CODE") {
    return "Invalid or expired code. Check your authenticator app.";
  }
  if (status === 403 && backendCode === "ACCOUNT_BLOCKED") {
    return "This account is blocked. Please contact support.";
  }
  if (status === 403) {
    return "You do not have permission to perform this action.";
  }
  if (status === 429 && backendCode === "ACCOUNT_LOCKED") {
    return "Too many wrong codes. Try again in 15 minutes.";
  }
  if (status === 429) {
    return "Too many attempts. Try again later.";
  }
  if (status === 400 && typeof backendMessage === "string" && backendMessage.trim()) {
    return backendMessage;
  }
  if (status === 503) {
    return "Service is temporarily unavailable. Please try again shortly.";
  }
  if (status >= 500) {
    return "Something went wrong on our end. Please try again.";
  }
  return "Unable to complete your request. Please try again.";
}

export function isValidPublicProduct(item: unknown): item is Product {
  if (!item || typeof item !== "object") {
    return false;
  }

  const candidate = item as Partial<Product>;

  if (
    candidate.shown !== true ||
    typeof candidate._id !== "string" ||
    candidate._id.trim().length === 0 ||
    typeof candidate.name !== "string" ||
    candidate.name.trim().length === 0 ||
    typeof candidate.category !== "string" ||
    candidate.category.trim().length === 0 ||
    typeof candidate.packSize !== "string" ||
    candidate.packSize.trim().length === 0 ||
    typeof candidate.price !== "number" ||
    !Number.isFinite(candidate.price) ||
    candidate.price < 0 ||
    typeof candidate.finalPrice !== "number" ||
    !Number.isFinite(candidate.finalPrice) ||
    candidate.finalPrice < 0 ||
    typeof candidate.discountPercent !== "number" ||
    !Number.isFinite(candidate.discountPercent) ||
    candidate.discountPercent < 0 ||
    candidate.discountPercent > 90 ||
    typeof candidate.stock !== "number" ||
    !Number.isInteger(candidate.stock) ||
    candidate.stock < 0
  ) {
    return false;
  }

  if (
    candidate.description !== undefined &&
    typeof candidate.description !== "string"
  ) {
    return false;
  }

  if (candidate.image !== undefined && candidate.image !== null) {
    if (
      typeof candidate.image !== "object" ||
      typeof candidate.image.url !== "string" ||
      typeof candidate.image.publicId !== "string"
    ) {
      return false;
    }
  }

  return true;
}

export async function fetchPublicProducts(
  signal?: AbortSignal
): Promise<Product[]> {
  let response: Response;

  try {
    response = await fetch("/api/products", {
      method: "GET",
      credentials: "include",
      headers: {
        Accept: "application/json",
      },
      signal,
    });
  } catch (err) {
    if (err instanceof Error && err.name === "AbortError") {
      throw err;
    }
    throw new ApiClientError(
      "Unable to load products right now. Please check your connection and try again."
    );
  }

  if (!response.ok) {
    throw new ApiClientError(
      "Unable to load products right now. Please try again.",
      response.status
    );
  }

  let payload: unknown;
  try {
    payload = await response.json();
  } catch {
    throw new ApiClientError(
      "Received an unexpected response while loading products.",
      response.status
    );
  }

  const parsed = payload as Partial<ApiSuccessResponse<unknown>>;
  if (!parsed || parsed.success !== true || !Array.isArray(parsed.data)) {
    throw new ApiClientError(
      "Unable to load products right now. Please try again.",
      response.status
    );
  }

  return parsed.data.filter(isValidPublicProduct);
}


export async function loginWithTotp(
  credentials: LoginCredentials,
  signal?: AbortSignal
): Promise<AuthUser> {
  let response: Response;
  try {
    response = await fetch("/api/auth/login", {
      method: "POST",
      credentials: "include",
      headers: {
        Accept: "application/json",
        "Content-Type": "application/json",
        [REQUIRED_CSRF_HEADER_NAME]: REQUIRED_CSRF_HEADER_VALUE,
      },
      body: JSON.stringify({
        identifier: credentials.identifier,
        code: credentials.code,
      }),
      signal,
    });
  } catch (err) {
    if (err instanceof Error && err.name === "AbortError") {
      throw err;
    }
    throw new ApiClientError(
      "Unable to reach the server. Please check your connection and try again."
    );
  }

  let payload: unknown = null;
  try {
    payload = await response.json();
  } catch {
    payload = null;
  }

  const parsedError = payload as {
    error?: { code?: string; message?: string };
  } | null;

  if (!response.ok) {
    const code = parsedError?.error?.code;
    const msg = mapSafeAuthErrorMessage(
      response.status,
      parsedError?.error?.message,
      code
    );
    throw new ApiClientError(msg, response.status, code);
  }

  const parsed = payload as Partial<ApiSuccessResponse<unknown>> | null;
  if (!parsed || parsed.success !== true || !parsed.data) {
    throw new ApiClientError(
      "Received an unexpected response while signing in.",
      response.status
    );
  }

  const rawUser = parsed.data as Record<string, unknown>;
  const normalizedUser: AuthUser = {
    name: typeof rawUser.name === "string" ? rawUser.name : null,
    email: typeof rawUser.email === "string" ? rawUser.email : null,
    phone: typeof rawUser.phone === "string" ? rawUser.phone : null,
    role: rawUser.role as UserRole,
    avatarUrl: typeof rawUser.avatarUrl === "string" ? rawUser.avatarUrl : null,
  };

  if (!isValidAuthUser(normalizedUser)) {
    throw new ApiClientError(
      "Received an unexpected account response.",
      response.status
    );
  }

  return normalizedUser;
}

export async function fetchCurrentSession(
  signal?: AbortSignal
): Promise<AuthUser | null> {
  let response: Response;
  try {
    response = await fetch("/api/auth/me", {
      method: "GET",
      credentials: "include",
      headers: {
        Accept: "application/json",
      },
      signal,
    });
  } catch (err) {
    if (err instanceof Error && err.name === "AbortError") {
      throw err;
    }
    throw new ApiClientError(
      "Unable to verify your session right now. Please try again."
    );
  }

  let payload: unknown = null;
  try {
    payload = await response.json();
  } catch {
    payload = null;
  }

  if (!response.ok) {
    const parsedError = payload as {
      error?: { code?: string; message?: string };
    } | null;
    const code = parsedError?.error?.code;
    throw new ApiClientError(
      mapSafeAuthErrorMessage(response.status, parsedError?.error?.message, code),
      response.status,
      code
    );
  }

  const parsed = payload as Partial<ApiSuccessResponse<unknown>> | null;
  if (!parsed || parsed.success !== true) {
    throw new ApiClientError(
      "Unexpected response while checking session.",
      response.status
    );
  }

  if (parsed.data === null || parsed.data === undefined) {
    return null;
  }

  if (!isValidAuthUser(parsed.data)) {
    return null;
  }

  return parsed.data;
}

export async function logoutSession(): Promise<void> {
  let response: Response;
  try {
    response = await fetch("/api/auth/logout", {
      method: "POST",
      credentials: "include",
      headers: {
        Accept: "application/json",
        [REQUIRED_CSRF_HEADER_NAME]: REQUIRED_CSRF_HEADER_VALUE,
      },
    });
  } catch {
    throw new ApiClientError(
      "Unable to reach the server to log out. Please try again."
    );
  }

  if (!response.ok) {
    throw new ApiClientError(
      "Unable to complete logout right now. Please try again.",
      response.status
    );
  }
}

export async function verifyAdminAccess(signal?: AbortSignal): Promise<boolean> {
  let response: Response;
  try {
    response = await fetch("/api/admin/customers", {
      method: "GET",
      credentials: "include",
      headers: {
        Accept: "application/json",
      },
      signal,
    });
  } catch (err) {
    if (err instanceof Error && err.name === "AbortError") {
      throw err;
    }
    throw new ApiClientError(
      "Unable to verify admin permissions right now."
    );
  }

  if (response.status === 401 || response.status === 403) {
    return false;
  }

  if (!response.ok) {
    throw new ApiClientError(
      "Unable to verify admin permissions right now.",
      response.status
    );
  }

  return true;
}

export async function startCustomerSignup(
  payloadInput: RegisterStartPayload,
  signal?: AbortSignal
): Promise<RegisterStartResult> {
  let response: Response;
  try {
    response = await fetch("/api/auth/register", {
      method: "POST",
      credentials: "include",
      headers: {
        Accept: "application/json",
        "Content-Type": "application/json",
        [REQUIRED_CSRF_HEADER_NAME]: REQUIRED_CSRF_HEADER_VALUE,
      },
      body: JSON.stringify({
        name: payloadInput.name,
        identifier: payloadInput.identifier,
      }),
      signal,
    });
  } catch (err) {
    if (err instanceof Error && err.name === "AbortError") {
      throw err;
    }
    throw new ApiClientError(
      "Unable to reach the server. Please check your connection and try again."
    );
  }

  let payload: unknown = null;
  try {
    payload = await response.json();
  } catch {
    payload = null;
  }

  const parsedError = payload as {
    error?: { code?: string; message?: string };
  } | null;

  if (!response.ok) {
    const code = parsedError?.error?.code;
    const msg = mapSafeAuthErrorMessage(
      response.status,
      parsedError?.error?.message,
      code
    );
    throw new ApiClientError(msg, response.status, code);
  }

  const parsed = payload as Partial<ApiSuccessResponse<unknown>> | null;
  const data = parsed?.data as Partial<RegisterStartResult> | undefined;
  if (
    !parsed ||
    parsed.success !== true ||
    !data ||
    typeof data.qrCodeDataUrl !== "string" ||
    !data.qrCodeDataUrl.startsWith("data:image/") ||
    typeof data.manualKey !== "string" ||
    !data.manualKey.trim()
  ) {
    throw new ApiClientError(
      "Received an unexpected authenticator setup response.",
      response.status
    );
  }

  return {
    qrCodeDataUrl: data.qrCodeDataUrl,
    manualKey: data.manualKey,
  };
}

export async function verifyCustomerSignup(
  payloadInput: RegisterVerifyPayload,
  signal?: AbortSignal
): Promise<AuthUser> {
  let response: Response;
  try {
    response = await fetch("/api/auth/register/verify", {
      method: "POST",
      credentials: "include",
      headers: {
        Accept: "application/json",
        "Content-Type": "application/json",
        [REQUIRED_CSRF_HEADER_NAME]: REQUIRED_CSRF_HEADER_VALUE,
      },
      body: JSON.stringify({
        identifier: payloadInput.identifier,
        code: payloadInput.code,
      }),
      signal,
    });
  } catch (err) {
    if (err instanceof Error && err.name === "AbortError") {
      throw err;
    }
    throw new ApiClientError(
      "Unable to reach the server. Please check your connection and try again."
    );
  }

  let payload: unknown = null;
  try {
    payload = await response.json();
  } catch {
    payload = null;
  }

  const parsedError = payload as {
    error?: { code?: string; message?: string };
  } | null;

  if (!response.ok) {
    const code = parsedError?.error?.code;
    const msg = mapSafeAuthErrorMessage(
      response.status,
      parsedError?.error?.message,
      code
    );
    throw new ApiClientError(msg, response.status, code);
  }

  const parsed = payload as Partial<ApiSuccessResponse<unknown>> | null;
  if (!parsed || parsed.success !== true || !parsed.data) {
    throw new ApiClientError(
      "Received an unexpected response while creating your account.",
      response.status
    );
  }

  const rawUser = parsed.data as Record<string, unknown>;
  const normalizedUser: AuthUser = {
    name: typeof rawUser.name === "string" ? rawUser.name : null,
    email: typeof rawUser.email === "string" ? rawUser.email : null,
    phone: typeof rawUser.phone === "string" ? rawUser.phone : null,
    role: rawUser.role as UserRole,
    avatarUrl: typeof rawUser.avatarUrl === "string" ? rawUser.avatarUrl : null,
  };

  if (!isValidAuthUser(normalizedUser)) {
    throw new ApiClientError(
      "Received an unexpected account response.",
      response.status
    );
  }

  return normalizedUser;
}

export async function updateUserAvatar(
  avatarUrl: string | null,
  signal?: AbortSignal
): Promise<AuthUser> {
  let response: Response;
  try {
    response = await fetch("/api/auth/avatar", {
      method: "PATCH",
      credentials: "include",
      headers: {
        Accept: "application/json",
        "Content-Type": "application/json",
        [REQUIRED_CSRF_HEADER_NAME]: REQUIRED_CSRF_HEADER_VALUE,
      },
      body: JSON.stringify({ avatarUrl }),
      signal,
    });
  } catch (err) {
    if (err instanceof Error && err.name === "AbortError") {
      throw err;
    }
    throw new ApiClientError(
      "Unable to reach the server to update your avatar. Please try again."
    );
  }

  let payload: unknown = null;
  try {
    payload = await response.json();
  } catch {
    payload = null;
  }

  const parsedError = payload as {
    error?: { code?: string; message?: string };
  } | null;

  if (!response.ok) {
    const code = parsedError?.error?.code;
    throw new ApiClientError(
      mapSafeAuthErrorMessage(response.status, parsedError?.error?.message, code),
      response.status,
      code
    );
  }

  const parsed = payload as Partial<ApiSuccessResponse<unknown>> | null;
  if (!parsed || parsed.success !== true || !parsed.data) {
    throw new ApiClientError(
      "Received an unexpected response while updating your avatar.",
      response.status
    );
  }

  const rawUser = parsed.data as Record<string, unknown>;
  const normalizedUser: AuthUser = {
    name: typeof rawUser.name === "string" ? rawUser.name : null,
    email: typeof rawUser.email === "string" ? rawUser.email : null,
    phone: typeof rawUser.phone === "string" ? rawUser.phone : null,
    role: rawUser.role as UserRole,
    avatarUrl: typeof rawUser.avatarUrl === "string" ? rawUser.avatarUrl : null,
  };

  if (!isValidAuthUser(normalizedUser)) {
    throw new ApiClientError(
      "Received an unexpected account response.",
      response.status
    );
  }

  return normalizedUser;
}

/* ============================================================
   ADMIN PORTAL API TYPES & FUNCTIONS
   ============================================================ */

export type OrderStatus = "pending" | "confirmed" | "delivered" | "cancelled";

export interface AdminOrderItem {
  product: string;
  name: string;
  packSize: string;
  unitPrice: number;
  quantity: number;
  lineTotal: number;
}

export interface AdminOrder {
  _id: string;
  orderNumber: string;
  items: AdminOrderItem[];
  deliveryDetails: {
    name: string;
    phone: string;
    address: string;
    note?: string;
  };
  total: number;
  status: OrderStatus;
  createdAt: string;
}

export interface AdminProductInput {
  name: string;
  description?: string;
  category: string;
  packSize: string;
  price: number;
  discountPercent?: number;
  stock: number;
  shown: boolean;
}

export interface AdminCustomer {
  _id: string;
  name: string | null;
  email: string | null;
  mobile: string | null;
  status: "active" | "blocked";
  orderCount: number;
  totalSpent: number;
  createdAt: string;
}

export interface AdminReset2faResult {
  customer: {
    _id: string;
    name: string | null;
    email: string | null;
    mobile: string | null;
    status: "active" | "blocked";
  };
  qrCodeDataUrl: string;
  manualKey: string;
  whatsappUrl: string | null;
}

export interface StoreSettingsData {
  logo: { url: string } | null;
}

async function adminRequest<T>(
  url: string,
  init: RequestInit = {}
): Promise<T> {
  const method = (init.method || "GET").toUpperCase();
  const isWrite = method !== "GET" && method !== "HEAD";
  const isFormData =
    typeof FormData !== "undefined" && init.body instanceof FormData;

  const headers: Record<string, string> = {
    Accept: "application/json",
    ...(isWrite ? { [REQUIRED_CSRF_HEADER_NAME]: REQUIRED_CSRF_HEADER_VALUE } : {}),
    ...(!isFormData && isWrite ? { "Content-Type": "application/json" } : {}),
  };

  let response: Response;
  try {
    response = await fetch(url, {
      ...init,
      credentials: "include",
      headers: {
        ...headers,
        ...(init.headers as Record<string, string> | undefined),
      },
    });
  } catch (err) {
    if (err instanceof Error && err.name === "AbortError") throw err;
    throw new ApiClientError(
      "Unable to reach the server. Please check your connection.",
      0
    );
  }

  let payload: unknown = null;
  try {
    payload = await response.json();
  } catch {
    payload = null;
  }

  const parsedError = payload as {
    error?: { code?: string; message?: string };
  } | null;

  if (!response.ok) {
    throw new ApiClientError(
      parsedError?.error?.message || `Request failed (${response.status}).`,
      response.status,
      parsedError?.error?.code
    );
  }

  const parsed = payload as Partial<ApiSuccessResponse<T>> | null;
  if (!parsed || parsed.success !== true) {
    throw new ApiClientError("Unexpected server response.", response.status);
  }

  return parsed.data as T;
}

export function fetchAdminOrders(
  status?: OrderStatus | "all",
  signal?: AbortSignal
): Promise<AdminOrder[]> {
  const qs =
    status && status !== "all" ? `?status=${encodeURIComponent(status)}` : "";
  return adminRequest<AdminOrder[]>(`/api/admin/orders${qs}`, { signal });
}

export function updateAdminOrderStatus(
  id: string,
  status: OrderStatus
): Promise<AdminOrder> {
  return adminRequest<AdminOrder>(`/api/admin/orders/${encodeURIComponent(id)}`, {
    method: "PATCH",
    body: JSON.stringify({ status }),
  });
}

export function fetchAdminProducts(signal?: AbortSignal): Promise<Product[]> {
  return adminRequest<Product[]>("/api/admin/products", { signal });
}

export function createAdminProduct(
  input: AdminProductInput
): Promise<Product> {
  return adminRequest<Product>("/api/admin/products", {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export function updateAdminProduct(
  id: string,
  input: Partial<AdminProductInput>
): Promise<Product> {
  return adminRequest<Product>(
    `/api/admin/products/${encodeURIComponent(id)}`,
    {
      method: "PATCH",
      body: JSON.stringify(input),
    }
  );
}

export function deleteAdminProduct(id: string): Promise<{ deleted: boolean }> {
  return adminRequest<{ deleted: boolean }>(
    `/api/admin/products/${encodeURIComponent(id)}`,
    { method: "DELETE" }
  );
}

export function uploadAdminProductImage(
  id: string,
  file: File
): Promise<Product> {
  const form = new FormData();
  form.append("image", file);
  return adminRequest<Product>(
    `/api/admin/products/${encodeURIComponent(id)}/image`,
    {
      method: "POST",
      body: form,
    }
  );
}

export function fetchAdminCustomers(
  signal?: AbortSignal
): Promise<AdminCustomer[]> {
  return adminRequest<AdminCustomer[]>("/api/admin/customers", { signal });
}

export function updateAdminCustomerStatus(
  id: string,
  status: "active" | "blocked"
): Promise<AdminCustomer> {
  return adminRequest<AdminCustomer>(
    `/api/admin/customers/${encodeURIComponent(id)}`,
    {
      method: "PATCH",
      body: JSON.stringify({ status }),
    }
  );
}

export function resetAdminCustomer2fa(
  id: string
): Promise<AdminReset2faResult> {
  return adminRequest<AdminReset2faResult>(
    `/api/admin/customers/${encodeURIComponent(id)}/reset-2fa`,
    {
      method: "POST",
      body: JSON.stringify({}),
    }
  );
}

export function fetchStoreSettings(
  signal?: AbortSignal
): Promise<StoreSettingsData> {
  return adminRequest<StoreSettingsData>("/api/store", { signal });
}

export function uploadAdminStoreLogo(file: File): Promise<StoreSettingsData> {
  const form = new FormData();
  form.append("image", file);
  return adminRequest<StoreSettingsData>("/api/admin/store/logo", {
    method: "POST",
    body: form,
  });
}

export function deleteAdminStoreLogo(): Promise<StoreSettingsData> {
  return adminRequest<StoreSettingsData>("/api/admin/store/logo", {
    method: "DELETE",
  });
}

export interface OrderItemPayload {
  productId: string;
  quantity: number;
}

export interface DeliveryDetailsPayload {
  name: string;
  phone: string;
  address: string;
  note?: string;
}

export interface CustomerOrderItem {
  product: string;
  name: string;
  packSize: string;
  price: number;
  quantity: number;
}

export interface CustomerOrder {
  _id: string;
  orderNumber: string;
  items: CustomerOrderItem[];
  total: number;
  deliveryDetails: {
    name: string;
    phone: string;
    address: string;
    note?: string;
  };
  status: "pending" | "confirmed" | "delivered" | "cancelled";
  createdAt: string;
  whatsappLink: string | null;
}

export async function createCustomerOrder(
  payload: {
    items: OrderItemPayload[];
    deliveryDetails: DeliveryDetailsPayload;
  },
  signal?: AbortSignal
): Promise<CustomerOrder> {
  return adminRequest<CustomerOrder>("/api/orders", {
    method: "POST",
    body: JSON.stringify(payload),
    signal,
  });
}

export async function fetchMyOrders(
  signal?: AbortSignal
): Promise<CustomerOrder[]> {
  return adminRequest<CustomerOrder[]>("/api/orders/mine", { signal });
}
