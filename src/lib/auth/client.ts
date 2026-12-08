"use client";

import { inferAdditionalFields } from "better-auth/client/plugins";
import { createAuthClient } from "better-auth/react";

import type { Auth } from "./server";

/** Browser auth client. Types only are imported from the server module. */
export const authClient = createAuthClient({ plugins: [inferAdditionalFields<Auth>()] });
