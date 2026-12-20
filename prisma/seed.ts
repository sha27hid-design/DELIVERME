import { PrismaClient } from "@prisma/client";
import bcrypt from "bcryptjs";
import crypto from "crypto";
import { buildFallbackRouteCoords, interpolateAlongCoords, totalRouteDistanceKm } from "../src/lib/geo";
import { calculatePricing } from "../src/lib/pricing";

const prisma = new PrismaClient();

async function fetchSeedRoute(
  start: { lat: number; lng: number },
  end: { lat: number; lng: number }
): Promise<[number, number][]> {
  try {
    const url = `https://router.project-osrm.org/route/v1/driving/${start.lng},${start.lat};${end.lng},${end.lat}?overview=full&geometries=geojson`;
    const res = await fetch(url, { signal: AbortSignal.timeout(4000) });
    if (res.ok) {
      const data = await res.json();
      if (data.code === "Ok" && data.routes?.[0]?.geometry?.coordinates?.length > 2) {
        return data.routes[0].geometry.coordinates;
      }
    }
  } catch {
    // Use geometric arterial fallback if OSRM is unreachable during seeding
  }
  return buildFallbackRouteCoords(start, end);
}

async function main() {
  console.log("Seeding DELIVERME database...");
  const passwordHash = await bcrypt.hash("Demo@2026!", 10);

  // 1. Branches
  const branches = [
    { code: "BLR-CBD", name: "MG Road Command Hub", city: "Bengaluru", address: "MG Road Metro Plaza, Ashok Nagar", lat: 12.9756, lng: 77.6066, phone: "+91 80 4120 1001", managerName: "Vikram Menon", capacity: 180 },
    { code: "BLR-IND", name: "Indiranagar Micro-Hub", city: "Bengaluru", address: "100 Feet Road, HAL 2nd Stage", lat: 12.9719, lng: 77.6412, phone: "+91 80 4120 1002", managerName: "Ananya Rao", capacity: 140 },
    { code: "BLR-KOR", name: "Koramangala Express Depot", city: "Bengaluru", address: "80 Feet Road, 4th Block", lat: 12.9352, lng: 77.6245, phone: "+91 80 4120 1003", managerName: "Karthik Hegde", capacity: 160 },
    { code: "BLR-WFD", name: "Whitefield Logistics Park", city: "Bengaluru", address: "ITPL Main Road, Whitefield", lat: 12.985, lng: 77.7364, phone: "+91 80 4120 1004", managerName: "Meera Nair", capacity: 220 },
  ];

  const branchMap: Record<string, string> = {};
  for (const b of branches) {
    const rec = await prisma.branch.upsert({
      where: { code: b.code },
      update: b,
      create: b,
    });
    branchMap[b.code] = rec.id;
  }

  // 2. Delivery Zones (GeoJSON polygons around real Bengaluru neighborhoods)
  const zones = [
    {
      code: "Z-CBD",
      branchId: branchMap["BLR-CBD"],
      name: "CBD & MG Road Core",
      surgeMultiplier: 1.1,
      baseSlaMinutes: 30,
      color: "#06B6D4",
      coords: [[[77.575, 12.990], [77.620, 12.990], [77.620, 12.955], [77.575, 12.955], [77.575, 12.990]]],
    },
    {
      code: "Z-IND",
      branchId: branchMap["BLR-IND"],
      name: "Indiranagar & Ulsoor",
      surgeMultiplier: 1.0,
      baseSlaMinutes: 35,
      color: "#22D3EE",
      coords: [[[77.620, 12.992], [77.665, 12.992], [77.665, 12.952], [77.620, 12.952], [77.620, 12.992]]],
    },
    {
      code: "Z-KOR",
      branchId: branchMap["BLR-KOR"],
      name: "Koramangala & HSR",
      surgeMultiplier: 1.15,
      baseSlaMinutes: 40,
      color: "#3B82F6",
      coords: [[[77.600, 12.950], [77.660, 12.950], [77.660, 12.898], [77.600, 12.898], [77.600, 12.950]]],
    },
    {
      code: "Z-WFD",
      branchId: branchMap["BLR-WFD"],
      name: "Whitefield Tech Corridor",
      surgeMultiplier: 1.05,
      baseSlaMinutes: 50,
      color: "#0EA5E9",
      coords: [[[77.690, 13.005], [77.765, 13.005], [77.765, 12.948], [77.690, 12.948], [77.690, 13.005]]],
    },
    {
      code: "Z-JAY",
      branchId: branchMap["BLR-CBD"],
      name: "Jayanagar & BTM",
      surgeMultiplier: 1.0,
      baseSlaMinutes: 45,
      color: "#38BDF8",
      coords: [[[77.560, 12.952], [77.610, 12.952], [77.610, 12.900], [77.560, 12.900], [77.560, 12.952]]],
    },
  ];

  for (const z of zones) {
    await prisma.deliveryZone.upsert({
      where: { code: z.code },
      update: {
        name: z.name,
        polygonJson: JSON.stringify(z.coords),
        surgeMultiplier: z.surgeMultiplier,
        baseSlaMinutes: z.baseSlaMinutes,
        color: z.color,
      },
      create: {
        code: z.code,
        branchId: z.branchId,
        name: z.name,
        polygonJson: JSON.stringify(z.coords),
        surgeMultiplier: z.surgeMultiplier,
        baseSlaMinutes: z.baseSlaMinutes,
        color: z.color,
      },
    });
  }

  // 3. Pricing Rules
  const pricingRules = [
    { code: "INSTANT", name: "Instant 45-Min", serviceType: "INSTANT", vehicleType: "BIKE", baseFare: 65, perKmRate: 16, perKgRate: 10, surgeMultiplier: 1.0, commissionPct: 18, minFare: 65, cancelFeeAfterAssign: 40 },
    { code: "EXPRESS", name: "Express City", serviceType: "EXPRESS", vehicleType: "BIKE", baseFare: 49, perKmRate: 13, perKgRate: 8, surgeMultiplier: 1.0, commissionPct: 18, minFare: 50, cancelFeeAfterAssign: 30 },
    { code: "SAME_DAY", name: "Same-Day Economy", serviceType: "SAME_DAY", vehicleType: "EV_SCOOTER", baseFare: 35, perKmRate: 9, perKgRate: 6, surgeMultiplier: 1.0, commissionPct: 16, minFare: 40, cancelFeeAfterAssign: 20 },
    { code: "SCHEDULED", name: "Scheduled Window", serviceType: "SCHEDULED", vehicleType: "EV_VAN", baseFare: 85, perKmRate: 15, perKgRate: 8, surgeMultiplier: 1.0, commissionPct: 20, minFare: 90, cancelFeeAfterAssign: 50 },
    { code: "BULK", name: "Enterprise Bulk", serviceType: "BULK", vehicleType: "CARGO_TRUCK", baseFare: 220, perKmRate: 24, perKgRate: 5, surgeMultiplier: 1.0, commissionPct: 15, minFare: 250, cancelFeeAfterAssign: 120 },
    { code: "RETURN", name: "Reverse Pickup", serviceType: "RETURN", vehicleType: "BIKE", baseFare: 39, perKmRate: 10, perKgRate: 6, surgeMultiplier: 1.0, commissionPct: 16, minFare: 45, cancelFeeAfterAssign: 25 },
  ];

  for (const r of pricingRules) {
    await prisma.pricingRule.upsert({
      where: { code: r.code },
      update: r,
      create: r,
    });
  }

  // 4. Core Users (all clearly flagged isDemo: true)
  const superAdmin = await prisma.user.upsert({
    where: { email: "superadmin@deliverme.demo" },
    update: {},
    create: {
      email: "superadmin@deliverme.demo",
      passwordHash,
      fullName: "Elena Vance",
      phone: "+91 98450 00001",
      role: "SUPER_ADMIN",
      isDemo: true,
    },
  });

  const admin = await prisma.user.upsert({
    where: { email: "admin@deliverme.demo" },
    update: {},
    create: {
      email: "admin@deliverme.demo",
      passwordHash,
      fullName: "Siddharth Kulkarni",
      phone: "+91 98450 00002",
      role: "ADMIN",
      isDemo: true,
    },
  });

  await prisma.user.upsert({
    where: { email: "dispatch@deliverme.demo" },
    update: {},
    create: {
      email: "dispatch@deliverme.demo",
      passwordHash,
      fullName: "Priya Deshmukh",
      phone: "+91 98450 00003",
      role: "DISPATCHER",
      isDemo: true,
    },
  });

  const customerUser = await prisma.user.upsert({
    where: { email: "customer@deliverme.demo" },
    update: {},
    create: {
      email: "customer@deliverme.demo",
      passwordHash,
      fullName: "Aarav Sharma",
      phone: "+91 98450 11223",
      role: "CUSTOMER",
      isDemo: true,
    },
  });

  const customerProfile = await prisma.customerProfile.upsert({
    where: { userId: customerUser.id },
    update: {},
    create: {
      userId: customerUser.id,
      walletBalance: 4850,
      loyaltyPoints: 1240,
      defaultCity: "Bengaluru",
    },
  });

  const existingAddrs = await prisma.savedAddress.count({ where: { userId: customerUser.id } });
  if (existingAddrs === 0) {
    await prisma.savedAddress.createMany({
      data: [
        { userId: customerUser.id, label: "Home", address: "100 Feet Road, HAL 2nd Stage, Indiranagar, Bengaluru", landmark: "Near Metro Station", lat: 12.9719, lng: 77.6412, isDefault: true },
        { userId: customerUser.id, label: "Office", address: "24 Vittal Mallya Road, UB City, Bengaluru", landmark: "Concierge Tower B", lat: 12.9718, lng: 77.596, isDefault: false },
        { userId: customerUser.id, label: "Studio", address: "80 Feet Road, 4th Block, Koramangala, Bengaluru", landmark: "Opposite Sony World", lat: 12.9352, lng: 77.6245, isDefault: false },
      ],
    });
  }

  const merchantUser = await prisma.user.upsert({
    where: { email: "merchant@deliverme.demo" },
    update: {},
    create: {
      email: "merchant@deliverme.demo",
      passwordHash,
      fullName: "Kabir Malhotra",
      phone: "+91 98450 33445",
      role: "MERCHANT",
      isDemo: true,
    },
  });

  const merchantProfile = await prisma.merchantProfile.upsert({
    where: { userId: merchantUser.id },
    update: {},
    create: {
      userId: merchantUser.id,
      businessName: "Veloce Commerce Labs",
      businessType: "E_COMMERCE",
      gstNumber: "29AABCV4821K1Z5",
      address: "MG Road Metro Plaza, Ashok Nagar, Bengaluru",
      lat: 12.9756,
      lng: 77.6066,
      planTier: "ENTERPRISE",
      approvalStatus: "APPROVED",
      monthlyQuota: 10000,
      walletBalance: 42500,
      isDemo: true,
    },
  });

  // Pending merchant for Admin approval queue
  const pendingMerchantUser = await prisma.user.upsert({
    where: { email: "nova.pharma@deliverme.demo" },
    update: {},
    create: {
      email: "nova.pharma@deliverme.demo",
      passwordHash,
      fullName: "Dr. Nandini Iyer",
      phone: "+91 98450 77889",
      role: "MERCHANT",
      status: "PENDING_VERIFICATION",
      isDemo: true,
    },
  });

  await prisma.merchantProfile.upsert({
    where: { userId: pendingMerchantUser.id },
    update: {},
    create: {
      userId: pendingMerchantUser.id,
      businessName: "NovaCare Pharma Direct",
      businessType: "PHARMA",
      gstNumber: "29AACCN9912M1Z2",
      address: "11th Main Road, 4th Block, Jayanagar, Bengaluru",
      lat: 12.925,
      lng: 77.5838,
      planTier: "GROWTH",
      approvalStatus: "PENDING",
      isDemo: true,
    },
  });

  // 5. Couriers (8 verified active demo couriers + 1 pending KYC)
  const courierSpecs = [
    { email: "courier@deliverme.demo", name: "Rohan Nair", phone: "+91 98450 20001", vehicle: "EV_VAN", plate: "KA-01-EV-4821", model: "Tata Ace EV", lat: 12.9741, lng: 77.6189, branch: "BLR-CBD", rating: 4.94, completed: 842, status: "BUSY", online: true, verified: "VERIFIED" },
    { email: "arjun.rao@deliverme.demo", name: "Arjun Rao", phone: "+91 98450 20002", vehicle: "BIKE", plate: "KA-03-HB-9012", model: "Ather 450X", lat: 12.9685, lng: 77.6382, branch: "BLR-IND", rating: 4.88, completed: 1205, status: "BUSY", online: true, verified: "VERIFIED" },
    { email: "dev.kapoor@deliverme.demo", name: "Dev Kapoor", phone: "+91 98450 20003", vehicle: "EV_SCOOTER", plate: "KA-05-EV-1143", model: "Ola S1 Pro", lat: 12.9369, lng: 77.6205, branch: "BLR-KOR", rating: 4.91, completed: 653, status: "BUSY", online: true, verified: "VERIFIED" },
    { email: "maya.singh@deliverme.demo", name: "Maya Singh", phone: "+91 98450 20004", vehicle: "EV_VAN", plate: "KA-01-EV-7730", model: "Mahindra Treo Zor", lat: 12.9522, lng: 77.6512, branch: "BLR-IND", rating: 4.96, completed: 912, status: "BUSY", online: true, verified: "VERIFIED" },
    { email: "sameer.khan@deliverme.demo", name: "Sameer Khan", phone: "+91 98450 20005", vehicle: "CARGO_TRUCK", plate: "KA-51-TR-3320", model: "Eicher Pro 2049 EV", lat: 12.9814, lng: 77.7102, branch: "BLR-WFD", rating: 4.82, completed: 418, status: "BUSY", online: true, verified: "VERIFIED" },
    { email: "kiran.gowda@deliverme.demo", name: "Kiran Gowda", phone: "+91 98450 20006", vehicle: "BIKE", plate: "KA-04-JM-5561", model: "TVS iQube", lat: 12.9905, lng: 77.5842, branch: "BLR-CBD", rating: 4.85, completed: 780, status: "AVAILABLE", online: true, verified: "VERIFIED" },
    { email: "nisha.patel@deliverme.demo", name: "Nisha Patel", phone: "+91 98450 20007", vehicle: "EV_SCOOTER", plate: "KA-03-EV-2284", model: "Ather Rizta", lat: 12.9212, lng: 77.6410, branch: "BLR-KOR", rating: 4.93, completed: 530, status: "AVAILABLE", online: true, verified: "VERIFIED" },
    { email: "farhan.ali@deliverme.demo", name: "Farhan Ali", phone: "+91 98450 20008", vehicle: "BIKE", plate: "KA-02-KL-8840", model: "Bajaj Chetak EV", lat: 12.9445, lng: 77.5902, branch: "BLR-CBD", rating: 4.79, completed: 312, status: "AVAILABLE", online: true, verified: "VERIFIED" },
    { email: "tanya.bose@deliverme.demo", name: "Tanya Bose", phone: "+91 98450 20009", vehicle: "EV_SCOOTER", plate: "KA-01-EV-9910", model: "Ather 450S", lat: 12.9710, lng: 77.6020, branch: "BLR-CBD", rating: 5.0, completed: 0, status: "OFFLINE", online: false, verified: "PENDING" },
  ];

  const courierProfiles: Record<string, string> = {};
  for (const c of courierSpecs) {
    const u = await prisma.user.upsert({
      where: { email: c.email },
      update: {},
      create: {
        email: c.email,
        passwordHash,
        fullName: c.name,
        phone: c.phone,
        role: "COURIER",
        status: c.verified === "PENDING" ? "PENDING_VERIFICATION" : "ACTIVE",
        isDemo: true,
      },
    });
    const cp = await prisma.courierProfile.upsert({
      where: { userId: u.id },
      update: {
        currentLat: c.lat,
        currentLng: c.lng,
        isOnline: c.online,
        availabilityStatus: c.status,
        lastLocationAt: c.online ? new Date() : null,
      },
      create: {
        userId: u.id,
        vehicleType: c.vehicle,
        vehicleNumber: c.plate,
        vehicleModel: c.model,
        licenseNumber: `KA01-2021-${Math.floor(100000 + Math.random() * 899999)}`,
        verificationStatus: c.verified,
        isOnline: c.online,
        availabilityStatus: c.status,
        rating: c.rating,
        completedCount: c.completed,
        walletBalance: c.completed * 32,
        incentivesEarned: Math.round(c.completed * 4.5),
        currentLat: c.lat,
        currentLng: c.lng,
        currentHeading: 45,
        currentSpeedKmh: c.status === "BUSY" ? 28 : 0,
        locationAccuracyM: 6,
        lastLocationAt: c.online ? new Date() : null,
        branchId: branchMap[c.branch],
        isDemo: true,
      },
    });
    courierProfiles[c.email] = cp.id;

    if (c.verified === "PENDING") {
      const docCount = await prisma.document.count({ where: { courierId: cp.id } });
      if (docCount === 0) {
        await prisma.document.createMany({
          data: [
            { courierId: cp.id, docType: "DRIVING_LICENSE", fileName: "tanya_dl_front.pdf", fileUrl: "/docs/sample-dl.pdf", status: "PENDING" },
            { courierId: cp.id, docType: "VEHICLE_RC", fileName: "ka01_ev_9910_rc.pdf", fileUrl: "/docs/sample-rc.pdf", status: "PENDING" },
          ],
        });
      }
    }
  }

  // 6. Real-Route Demo Deliveries
  const deliverySpecs = [
    {
      code: "DLM-1001", status: "IN_TRANSIT", priority: "HIGH", service: "INSTANT", vehicle: "EV_VAN",
      courierEmail: "courier@deliverme.demo", branch: "BLR-CBD", progress: 0.42,
      title: "Studio Camera Rig & Lenses", category: "ELECTRONICS", weight: 4.5,
      from: { name: "MG Road Hub", addr: "MG Road Metro Plaza, Bengaluru", phone: "+91 98450 33445", lat: 12.9756, lng: 77.6066 },
      to: { name: "Aarav Sharma", addr: "100 Feet Road, Indiranagar, Bengaluru", phone: "+91 98450 11223", lat: 12.9719, lng: 77.6412 },
    },
    {
      code: "DLM-1002", status: "IN_TRANSIT", priority: "NORMAL", service: "EXPRESS", vehicle: "BIKE",
      courierEmail: "arjun.rao@deliverme.demo", branch: "BLR-IND", progress: 0.65,
      title: "Legal Contract Folio", category: "DOCUMENT", weight: 0.6,
      from: { name: "Indiranagar Studio", addr: "12th Main, Indiranagar, Bengaluru", phone: "+91 98450 55110", lat: 12.9719, lng: 77.6412 },
      to: { name: "Vanguard Law", addr: "24 Vittal Mallya Rd, UB City, Bengaluru", phone: "+91 98450 55220", lat: 12.9718, lng: 77.5960 },
    },
    {
      code: "DLM-1003", status: "IN_TRANSIT", priority: "CRITICAL", service: "INSTANT", vehicle: "EV_SCOOTER",
      courierEmail: "dev.kapoor@deliverme.demo", branch: "BLR-KOR", progress: 0.28,
      title: "Cold-Chain Diagnostic Kit", category: "PHARMA", weight: 1.8,
      from: { name: "Apex Diagnostics", addr: "80 Feet Rd, Koramangala 4th Block", phone: "+91 98450 66110", lat: 12.9352, lng: 77.6245 },
      to: { name: "HSR Health Clinic", addr: "27th Main, Sector 2, HSR Layout", phone: "+91 98450 66220", lat: 12.9121, lng: 77.6446 },
    },
    {
      code: "DLM-1004", status: "PICKED_UP", priority: "NORMAL", service: "EXPRESS", vehicle: "EV_VAN",
      courierEmail: "maya.singh@deliverme.demo", branch: "BLR-IND", progress: 0.14,
      title: "Boutique Apparel Batch (6 boxes)", category: "FASHION", weight: 11.2,
      from: { name: "Domlur EGL", addr: "Embassy GolfLinks, Domlur, Bengaluru", phone: "+91 98450 77110", lat: 12.9489, lng: 77.6433 },
      to: { name: "Bellandur Ecospace", addr: "Outer Ring Road, Bellandur, Bengaluru", phone: "+91 98450 77220", lat: 12.9279, lng: 77.6806 },
    },
    {
      code: "DLM-1005", status: "IN_TRANSIT", priority: "HIGH", service: "BULK", vehicle: "CARGO_TRUCK",
      courierEmail: "sameer.khan@deliverme.demo", branch: "BLR-WFD", progress: 0.51,
      title: "Enterprise Server Rack Modules", category: "ELECTRONICS", weight: 86.0,
      from: { name: "Ulsoor Depot", addr: "Kensington Road, Ulsoor, Bengaluru", phone: "+91 98450 88110", lat: 12.9817, lng: 77.6200 },
      to: { name: "Whitefield ITPL", addr: "ITPL Main Road, Whitefield, Bengaluru", phone: "+91 98450 88220", lat: 12.9850, lng: 77.7364 },
    },
    {
      code: "DLM-1006", status: "DELAYED", priority: "HIGH", service: "EXPRESS", vehicle: "BIKE",
      courierEmail: null, branch: "BLR-CBD", progress: 0,
      title: "Architectural Scale Model", category: "FRAGILE", weight: 3.2,
      from: { name: "Malleshwaram Studio", addr: "Sampige Road, Malleshwaram, Bengaluru", phone: "+91 98450 99110", lat: 13.0031, lng: 77.5643 },
      to: { name: "Manyata Tech Park", addr: "Outer Ring Road, Hebbal, Bengaluru", phone: "+91 98450 99220", lat: 13.0456, lng: 77.6209 },
    },
    {
      code: "DLM-1007", status: "PENDING", priority: "NORMAL", service: "SAME_DAY", vehicle: "BIKE",
      courierEmail: null, branch: "BLR-KOR", progress: 0,
      title: "Specialty Coffee Roaster Order", category: "FOOD", weight: 2.4,
      from: { name: "BTM Roasters", addr: "16th Main, BTM Layout 2nd Stage", phone: "+91 98450 12121", lat: 12.9166, lng: 77.6101 },
      to: { name: "Jayanagar Cafe", addr: "11th Main, Jayanagar 4th Block", phone: "+91 98450 13131", lat: 12.9250, lng: 77.5838 },
    },
    {
      code: "DLM-1008", status: "DELIVERED", priority: "NORMAL", service: "EXPRESS", vehicle: "BIKE",
      courierEmail: "kiran.gowda@deliverme.demo", branch: "BLR-CBD", progress: 1,
      title: "MacBook Pro Repair Return", category: "ELECTRONICS", weight: 2.1,
      from: { name: "UB City Service Lab", addr: "24 Vittal Mallya Road, Bengaluru", phone: "+91 98450 14141", lat: 12.9718, lng: 77.5960 },
      to: { name: "Aarav Sharma", addr: "100 Feet Road, Indiranagar, Bengaluru", phone: "+91 98450 11223", lat: 12.9719, lng: 77.6412 },
    },
    {
      code: "DLM-1009", status: "DELIVERED", priority: "LOW", service: "SAME_DAY", vehicle: "EV_SCOOTER",
      courierEmail: "nisha.patel@deliverme.demo", branch: "BLR-KOR", progress: 1,
      title: "Designer Ceramic Vase Set", category: "FRAGILE", weight: 3.5,
      from: { name: "Koramangala Loft", addr: "80 Feet Rd, Koramangala, Bengaluru", phone: "+91 98450 15151", lat: 12.9352, lng: 77.6245 },
      to: { name: "Aarav Sharma", addr: "11th Main, Jayanagar 4th Block, Bengaluru", phone: "+91 98450 11223", lat: 12.9250, lng: 77.5838 },
    },
  ];

  for (const d of deliverySpecs) {
    const existing = await prisma.delivery.findUnique({ where: { trackingCode: d.code } });
    if (existing) continue;

    const coords = await fetchSeedRoute(
      { lat: d.from.lat, lng: d.from.lng },
      { lat: d.to.lat, lng: d.to.lng }
    );
    const distKm = Math.max(1.2, totalRouteDistanceKm(coords));
    const pricing = calculatePricing({
      distanceKm: distKm,
      weightKg: d.weight,
      serviceType: d.service,
      vehicleType: d.vehicle,
    });
    const courierId = d.courierEmail ? courierProfiles[d.courierEmail] : null;
    const now = new Date();
    const slaDueAt = new Date(now.getTime() + (d.status === "DELAYED" ? -12 : pricing.estimatedMins) * 60_000);

    const created = await prisma.delivery.create({
      data: {
        trackingCode: d.code,
        customerId: customerProfile.id,
        merchantId: merchantProfile.id,
        courierId,
        branchId: branchMap[d.branch],
        status: d.status,
        serviceType: d.service,
        priority: d.priority,
        vehicleRequired: d.vehicle,
        pickupAddress: d.from.addr,
        pickupContactName: d.from.name,
        pickupPhone: d.from.phone,
        pickupLat: d.from.lat,
        pickupLng: d.from.lng,
        dropoffAddress: d.to.addr,
        dropoffContactName: d.to.name,
        dropoffPhone: d.to.phone,
        dropoffLat: d.to.lat,
        dropoffLng: d.to.lng,
        parcelTitle: d.title,
        parcelCategory: d.category,
        weightKg: d.weight,
        declaredValue: d.category === "ELECTRONICS" ? 85000 : d.category === "PHARMA" ? 18500 : 4500,
        distanceKm: distKm,
        estimatedMins: pricing.estimatedMins,
        routeGeoJson: JSON.stringify({ type: "LineString", coordinates: coords }),
        routeProgress: d.progress,
        basePrice: pricing.basePrice,
        distanceCharge: pricing.distanceCharge,
        surgeCharge: pricing.surgeCharge,
        platformFee: pricing.platformFee,
        totalPrice: pricing.totalPrice,
        courierPayout: pricing.courierPayout,
        pickupOtp: String(1000 + Math.floor(Math.random() * 8999)),
        deliveryOtp: "4829",
        slaDueAt,
        assignedAt: courierId ? new Date(now.getTime() - 18 * 60_000) : null,
        pickedUpAt: ["PICKED_UP", "IN_TRANSIT", "DELIVERED"].includes(d.status) ? new Date(now.getTime() - 10 * 60_000) : null,
        deliveredAt: d.status === "DELIVERED" ? new Date(now.getTime() - 45 * 60_000) : null,
        isDemo: true,
      },
    });

    // Update courier current position along route if active
    if (courierId && ["IN_TRANSIT", "PICKED_UP"].includes(d.status)) {
      const pos = interpolateAlongCoords(coords, d.progress);
      await prisma.courierProfile.update({
        where: { id: courierId },
        data: {
          currentLat: pos.lat,
          currentLng: pos.lng,
          currentHeading: pos.heading,
          currentSpeedKmh: 28,
          lastLocationAt: new Date(),
        },
      });
    }

    // Event timeline
    await prisma.deliveryEvent.createMany({
      data: [
        { deliveryId: created.id, status: "PENDING", title: "Booking confirmed", message: `${d.title} registered in dispatch queue.`, actorRole: "CUSTOMER", createdAt: new Date(now.getTime() - 25 * 60_000) },
        ...(courierId
          ? [{ deliveryId: created.id, status: "ASSIGNED", title: "Courier assigned", message: "Automated dispatch matched nearest verified partner.", actorRole: "DISPATCHER", createdAt: new Date(now.getTime() - 18 * 60_000) }]
          : []),
        ...(["PICKED_UP", "IN_TRANSIT", "DELIVERED"].includes(d.status)
          ? [{ deliveryId: created.id, status: "PICKED_UP", title: "Parcel picked up", message: "Pickup OTP verified and handoff logged.", actorRole: "COURIER", createdAt: new Date(now.getTime() - 10 * 60_000) }]
          : []),
        ...(d.status === "IN_TRANSIT"
          ? [{ deliveryId: created.id, status: "IN_TRANSIT", title: "En route to destination", message: "Live telemetry active on 3D command map.", actorRole: "COURIER", createdAt: new Date(now.getTime() - 5 * 60_000) }]
          : []),
        ...(d.status === "DELAYED"
          ? [{ deliveryId: created.id, status: "DELAYED", title: "SLA delay warning", message: "Awaiting courier reassignment in North corridor.", actorRole: "SYSTEM", createdAt: new Date(now.getTime() - 3 * 60_000) }]
          : []),
        ...(d.status === "DELIVERED"
          ? [{ deliveryId: created.id, status: "DELIVERED", title: "Delivered successfully", message: "Recipient OTP verified and POD recorded.", actorRole: "COURIER", createdAt: new Date(now.getTime() - 45 * 60_000) }]
          : []),
      ],
    });

    await prisma.payment.create({
      data: {
        deliveryId: created.id,
        userId: customerUser.id,
        amount: pricing.totalPrice,
        currency: "INR",
        method: d.service === "BULK" ? "INVOICE" : "UPI",
        status: "PAID",
        reference: `PAY-${d.code}-${crypto.randomInt(1000, 9999)}`,
      },
    });

    if (d.status === "DELIVERED" && d.code === "DLM-1008") {
      await prisma.review.create({
        data: {
          deliveryId: created.id,
          authorId: customerUser.id,
          courierId,
          rating: 5,
          comment: "Live 3D tracking was pinpoint accurate and the parcel arrived 12 minutes early.",
        },
      });
    }
  }

  // 7. Invoices, Wallet Txns, Support, Incidents, API Keys, Config, Audit
  const invCount = await prisma.invoice.count({ where: { merchantId: merchantProfile.id } });
  if (invCount === 0) {
    await prisma.invoice.createMany({
      data: [
        { merchantId: merchantProfile.id, invoiceNo: "INV-2026-1101", periodLabel: "November 2026", shipmentCount: 412, subtotal: 58400, taxAmount: 10512, totalAmount: 68912, status: "PAID", dueAt: new Date("2026-12-05") },
        { merchantId: merchantProfile.id, invoiceNo: "INV-2026-1201", periodLabel: "December 2026 (MTD)", shipmentCount: 289, subtotal: 41250, taxAmount: 7425, totalAmount: 48675, status: "ISSUED", dueAt: new Date("2027-01-05") },
      ],
    });
  }

  const walletCount = await prisma.walletTransaction.count({ where: { userId: customerUser.id } });
  if (walletCount === 0) {
    await prisma.walletTransaction.createMany({
      data: [
        { userId: customerUser.id, type: "TOPUP", amount: 5000, balanceAfter: 5000, description: "Wallet top-up via UPI", reference: "UPI-994820" },
        { userId: customerUser.id, type: "DEBIT", amount: -150, balanceAfter: 4850, description: "Delivery charge DLM-1008", reference: "DLM-1008" },
      ],
    });
  }

  const apiKeyCount = await prisma.apiKey.count({ where: { merchantId: merchantProfile.id } });
  if (apiKeyCount === 0) {
    const rawKey = "dlm_live_demo_9f8a7b6c5d4e3f2a1b0c";
    await prisma.apiKey.create({
      data: {
        merchantId: merchantProfile.id,
        name: "Production Checkout Sync",
        keyPrefix: "dlm_live_demo",
        keyHash: crypto.createHash("sha256").update(rawKey).digest("hex"),
        scopes: "deliveries:read,deliveries:write,webhooks:read",
      },
    });
  }

  const incCount = await prisma.incident.count();
  if (incCount === 0) {
    const delayed = await prisma.delivery.findUnique({ where: { trackingCode: "DLM-1006" } });
    await prisma.incident.create({
      data: {
        deliveryId: delayed?.id ?? null,
        type: "DELAY",
        severity: "HIGH",
        title: "SLA Breach Risk — DLM-1006",
        description: "Architectural scale model awaits courier assignment in Malleshwaram corridor due to heavy peak demand.",
        status: "OPEN",
      },
    });
  }

  const ticketCount = await prisma.supportTicket.count();
  if (ticketCount === 0) {
    await prisma.supportTicket.create({
      data: {
        ticketNo: "TKT-4091",
        userId: customerUser.id,
        subject: "Fragile handling instruction update",
        message: "Please confirm the courier carries DLM-1001 upright during transit.",
        priority: "HIGH",
        status: "IN_PROGRESS",
        reply: "Dispatch has notified Rohan Nair directly via the partner app.",
      },
    });
  }

  const configs = [
    { key: "demo.mode.enabled", value: "true", category: "SYSTEM" },
    { key: "dispatch.auto.enabled", value: "true", category: "DISPATCH" },
    { key: "dispatch.max.radius.km", value: "12", category: "DISPATCH" },
    { key: "sla.warning.minutes", value: "10", category: "SLA" },
    { key: "cancellation.free.window.mins", value: "5", category: "BILLING" },
    { key: "platform.support.email", value: "ops@deliverme.platform", category: "BRAND" },
  ];
  for (const cfg of configs) {
    await prisma.platformConfig.upsert({ where: { key: cfg.key }, update: {}, create: cfg });
  }

  const auditCount = await prisma.auditLog.count();
  if (auditCount === 0) {
    await prisma.auditLog.createMany({
      data: [
        { actorId: superAdmin.id, actorEmail: superAdmin.email, actorRole: "SUPER_ADMIN", action: "PLATFORM_INIT", entity: "PlatformConfig", details: "Initialized DELIVERME v1.0 baseline rules & 4 Bengaluru hubs." },
        { actorId: admin.id, actorEmail: admin.email, actorRole: "ADMIN", action: "MERCHANT_APPROVED", entity: "MerchantProfile", entityId: merchantProfile.id, details: "Approved Veloce Commerce Labs (Enterprise tier)." },
      ],
    });
  }

  const notifCount = await prisma.notification.count({ where: { userId: customerUser.id } });
  if (notifCount === 0) {
    await prisma.notification.createMany({
      data: [
        { userId: customerUser.id, title: "DLM-1001 is on the way", body: "Rohan Nair (EV Van) is heading toward Indiranagar.", type: "DELIVERY", link: "/track/DLM-1001" },
        { userId: customerUser.id, title: "Wallet credited ₹5,000", body: "UPI top-up UPI-994820 confirmed.", type: "BILLING", link: "/customer" },
      ],
    });
  }

  console.log("DELIVERME seed completed cleanly.");
}

main()
  .catch((e) => {
    console.error("Seed failed:", e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
