import { z } from "zod";

/** The key format comes from LeadZ's API.md: 20 to 200 characters, no spaces. */
export const updateLeadzSchema = z
  .object({
    base_url: z
      .string()
      .trim()
      .url("La URL no es válida.")
      .refine((u) => u.startsWith("https://"), "La URL tiene que ser https."),
    api_key: z
      .string()
      .trim()
      .regex(/^\S{20,200}$/, "La llave tiene que tener de 20 a 200 caracteres, sin espacios."),
  })
  .partial()
  .refine((v) => Object.keys(v).length > 0, { message: "No se enviaron campos para actualizar." });
