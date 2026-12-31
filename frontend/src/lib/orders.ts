export interface DeliveryDetailsInput {
  name: string;
  phone: string;
  address: string;
  note?: string;
}

export interface DeliveryValidationResult {
  valid: boolean;
  errors: Partial<Record<"name" | "phone" | "address" | "note", string>>;
  sanitized?: {
    name: string;
    phone: string;
    address: string;
    note?: string;
  };
}

const DELIVERY_PHONE_CHARS_REGEX = /^\+?[\d\s-]+$/;
const DELIVERY_PHONE_DIGITS_REGEX = /^\d{9,15}$/;

export function validateDeliveryDetails(
  input: DeliveryDetailsInput
): DeliveryValidationResult {
  const errors: DeliveryValidationResult["errors"] = {};
  const name = (input.name ?? "").trim();
  const phone = (input.phone ?? "").trim();
  const address = (input.address ?? "").trim();
  const note = (input.note ?? "").trim();

  if (name.length < 2 || name.length > 80) {
    errors.name = "Name must be between 2 and 80 characters.";
  }

  const digits = phone.replace(/[\s\-+]/g, "");
  if (
    !DELIVERY_PHONE_CHARS_REGEX.test(phone) ||
    !DELIVERY_PHONE_DIGITS_REGEX.test(digits)
  ) {
    errors.phone = "Enter a valid phone number (9 to 15 digits).";
  }

  if (address.length < 8 || address.length > 300) {
    errors.address = "Full address must be between 8 and 300 characters.";
  }

  if (note.length > 200) {
    errors.note = "Note cannot exceed 200 characters.";
  }

  if (Object.keys(errors).length > 0) {
    return { valid: false, errors };
  }

  return {
    valid: true,
    errors: {},
    sanitized: {
      name,
      phone,
      address,
      ...(note.length > 0 ? { note } : {}),
    },
  };
}

export function canSubmitCheckout(
  itemCount: number,
  isAuthenticated: boolean,
  isSubmitting: boolean
): boolean {
  return itemCount > 0 && isAuthenticated && !isSubmitting;
}

export function formatOrderDateTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

export function getOrderStatusBadgeTone(
  status: "pending" | "confirmed" | "delivered" | "cancelled"
): { label: string; bg: string; color: string; border: string } {
  switch (status) {
    case "confirmed":
      return {
        label: "Confirmed",
        bg: "rgba(79, 124, 90, 0.14)",
        color: "#26432F",
        border: "rgba(79, 124, 90, 0.32)",
      };
    case "delivered":
      return {
        label: "Delivered",
        bg: "rgba(22, 132, 74, 0.14)",
        color: "#14532D",
        border: "rgba(22, 132, 74, 0.32)",
      };
    case "cancelled":
      return {
        label: "Cancelled",
        bg: "rgba(168, 50, 45, 0.12)",
        color: "#A8322D",
        border: "rgba(168, 50, 45, 0.3)",
      };
    default:
      return {
        label: "Pending",
        bg: "rgba(242, 193, 78, 0.24)",
        color: "#7A5200",
        border: "rgba(217, 155, 56, 0.42)",
      };
  }
}

export function resolveOrderWhatsAppHref(order: {
  orderNumber: string;
  items: { name: string; packSize: string; price: number; quantity: number }[];
  total: number;
  deliveryDetails: {
    name: string;
    phone: string;
    address: string;
    note?: string;
  };
  whatsappLink?: string | null;
}): string | null {
  if (order.whatsappLink && order.whatsappLink.startsWith("https://wa.me/")) {
    return order.whatsappLink;
  }
  return null;
}

