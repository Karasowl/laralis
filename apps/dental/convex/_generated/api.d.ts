/* eslint-disable */
/**
 * Generated `api` utility.
 *
 * THIS CODE IS AUTOMATICALLY GENERATED.
 *
 * To regenerate, run `npx convex dev`.
 * @module
 */

import type * as ResendOTP from "../ResendOTP.js";
import type * as ResendOTPPasswordReset from "../ResendOTPPasswordReset.js";
import type * as account from "../account.js";
import type * as auth from "../auth.js";
import type * as authBridge from "../authBridge.js";
import type * as authMigration from "../authMigration.js";
import type * as bookingAvailability from "../bookingAvailability.js";
import type * as http from "../http.js";
import type * as lib_access from "../lib/access.js";
import type * as lib_accessRules from "../lib/accessRules.js";
import type * as lib_reads from "../lib/reads.js";
import type * as lib_recurringDates from "../lib/recurringDates.js";
import type * as lib_serverSecret from "../lib/serverSecret.js";
import type * as lib_treatmentPage from "../lib/treatmentPage.js";
import type * as migration from "../migration.js";
import type * as mirroredTables from "../mirroredTables.js";
import type * as recurringExpenses from "../recurringExpenses.js";
import type * as rowBatch from "../rowBatch.js";
import type * as testHelpers from "../testHelpers.js";
import type * as treatmentList from "../treatmentList.js";
import type * as treatmentMoney from "../treatmentMoney.js";

import type {
  ApiFromModules,
  FilterApi,
  FunctionReference,
} from "convex/server";

declare const fullApi: ApiFromModules<{
  ResendOTP: typeof ResendOTP;
  ResendOTPPasswordReset: typeof ResendOTPPasswordReset;
  account: typeof account;
  auth: typeof auth;
  authBridge: typeof authBridge;
  authMigration: typeof authMigration;
  bookingAvailability: typeof bookingAvailability;
  http: typeof http;
  "lib/access": typeof lib_access;
  "lib/accessRules": typeof lib_accessRules;
  "lib/reads": typeof lib_reads;
  "lib/recurringDates": typeof lib_recurringDates;
  "lib/serverSecret": typeof lib_serverSecret;
  "lib/treatmentPage": typeof lib_treatmentPage;
  migration: typeof migration;
  mirroredTables: typeof mirroredTables;
  recurringExpenses: typeof recurringExpenses;
  rowBatch: typeof rowBatch;
  testHelpers: typeof testHelpers;
  treatmentList: typeof treatmentList;
  treatmentMoney: typeof treatmentMoney;
}>;

/**
 * A utility for referencing Convex functions in your app's public API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = api.myModule.myFunction;
 * ```
 */
export declare const api: FilterApi<
  typeof fullApi,
  FunctionReference<any, "public">
>;

/**
 * A utility for referencing Convex functions in your app's internal API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = internal.myModule.myFunction;
 * ```
 */
export declare const internal: FilterApi<
  typeof fullApi,
  FunctionReference<any, "internal">
>;

export declare const components: {};
