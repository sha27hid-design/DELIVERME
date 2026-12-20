import { z } from "zod";

export const loginSchema = z.object({
  email: z.string().email("Enter a valid email address"),
  password: z.string().min(6, "Password must be at least 6 characters"),
});

export const registerSchema = z.object({
  fullName: z.string().min(2).max(80),
  email: z.string().email(),
  phone: z.string().min(7).max(20).optional(),
  password: z.string().min(8, "Password must be at least 8 characters"),
  role: z.enum(["CUSTOMER", "COURIER", "MERCHANT"]).default("CUSTOMER"),
  businessName: z.string().min(2).max(120).optional(),
  businessType: z.string().optional(),
  address: z.string().optional(),
  vehicleType: z.enum(["BIKE", "EV_SCOOTER", "EV_VAN", "CARGO_TRUCK"]).optional(),
  vehicleNumber: z.string().max(24).optional(),
  licenseNumber: z.string().max(40).optional(),
});

export const createDeliverySchema = z.object({
  serviceType: z.enum(["INSTANT", "EXPRESS", "SAME_DAY", "SCHEDULED", "BULK", "RETURN"]).default("EXPRESS"),
  priority: z.enum(["LOW", "NORMAL", "HIGH", "CRITICAL"]).default("NORMAL"),
  vehicleRequired: z.enum(["BIKE", "EV_SCOOTER", "EV_VAN", "CARGO_TRUCK"]).default("BIKE"),
  pickupAddress: z.string().min(5).max(300),
  pickupContactName: z.string().min(2).max(80),
  pickupPhone: z.string().min(7).max(20),
  pickupLat: z.number().min(-90).max(90),
  pickupLng: z.number().min(-180).max(180),
  dropoffAddress: z.string().min(5).max(300),
  dropoffContactName: z.string().min(2).max(80),
  dropoffPhone: z.string().min(7).max(20),
  dropoffLat: z.number().min(-90).max(90),
  dropoffLng: z.number().min(-180).max(180),
  parcelTitle: z.string().min(2).max(120),
  parcelCategory: z.enum(["DOCUMENT", "ELECTRONICS", "FASHION", "PHARMA", "FOOD", "FRAGILE", "GENERAL"]).default("GENERAL"),
  weightKg: z.number().positive().max(2500).default(1),
  dimensionsCm: z.string().max(60).optional(),
  declaredValue: z.number().min(0).max(5000000).default(0),
  instructions: z.string().max(400).optional(),
  scheduledFor: z.string().optional(),
  paymentMethod: z.enum(["WALLET", "CARD", "UPI", "INVOICE", "COD"]).default("UPI"),
  isDemo: z.boolean().optional(),
});

export const locationUpdateSchema = z.object({
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
  heading: z.number().min(0).max(360).optional(),
  speedKmh: z.number().min(0).max(200).optional(),
  accuracyM: z.number().min(0).max(5000).optional(),
  deliveryId: z.string().optional().nullable(),
});

export const enquirySchema = z.object({
  fullName: z.string().min(2).max(80),
  email: z.string().email(),
  company: z.string().max(120).optional(),
  phone: z.string().max(24).optional(),
  monthlyVolume: z.string().max(60).optional(),
  topic: z.string().max(60).default("ENTERPRISE"),
  message: z.string().min(10).max(2000),
});

export const addressSchema = z.object({
  label: z.string().min(1).max(40),
  address: z.string().min(5).max(300),
  landmark: z.string().max(120).optional(),
  city: z.string().max(60).default("Bengaluru"),
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
  isDefault: z.boolean().optional(),
});
