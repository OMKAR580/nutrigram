import { z } from "zod";
import { USER_STATUSES } from "../models/User.js";
import {
  listAdminCustomers,
  updateAdminCustomerStatus,
  resetAdminCustomer2fa,
} from "../services/customer.service.js";
import { sendSuccess } from "../utils/apiResponse.js";

export const updateCustomerStatusSchema = {
  params: z.object({
    id: z.string().trim().min(1, "Customer ID is required"),
  }),
  body: z.object({
    status: z.enum(USER_STATUSES),
  }),
};

export const resetCustomer2faSchema = {
  params: z.object({
    id: z.string().trim().min(1, "Customer ID is required"),
  }),
  body: z.object({}).optional(),
};

/**
 * Create admin customer management controllers with injectable services for testing.
 */
export function createCustomerController({
  listCustomers = listAdminCustomers,
  updateCustomerStatus = updateAdminCustomerStatus,
  resetCustomer2fa = resetAdminCustomer2fa,
} = {}) {
  return {
    async listAdmin(_req, res, next) {
      try {
        const customers = await listCustomers();
        return sendSuccess(res, customers, 200);
      } catch (err) {
        return next(err);
      }
    },

    async updateStatus(req, res, next) {
      try {
        const customer = await updateCustomerStatus(
          req.params.id,
          req.body.status
        );
        return sendSuccess(res, customer, 200);
      } catch (err) {
        return next(err);
      }
    },

    async reset2fa(req, res, next) {
      try {
        const result = await resetCustomer2fa(req.params.id);
        return sendSuccess(res, result, 200);
      } catch (err) {
        return next(err);
      }
    },
  };
}
