export interface ProductImage {
  url: string;
  publicId: string;
}

export interface Product {
  _id: string;
  name: string;
  description?: string;
  category: string;
  packSize: string;
  price: number;
  discountPercent: number;
  finalPrice: number;
  stock: number;
  image?: ProductImage;
  shown: boolean;
  createdAt?: string;
  updatedAt?: string;
}

export interface ApiSuccessResponse<T> {
  success: true;
  data: T;
}

export interface ApiErrorResponse {
  success: false;
  error?: {
    code?: string;
    message?: string;
  };
}

export const CLOUDINARY_URL_PREFIX = "https://res.cloudinary.com/";

export function isValidProductImageUrl(url: unknown): url is string {
  return (
    typeof url === "string" &&
    (url.startsWith(CLOUDINARY_URL_PREFIX) ||
      url.startsWith("/images/products/"))
  );
}

export function formatPriceInr(amount: number): string {
  return `₹${amount.toLocaleString("en-IN")}`;
}

