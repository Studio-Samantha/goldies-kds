const assert = require("node:assert/strict");
const Module = require("node:module");
const test = require("node:test");

process.env.GOLDIES_TEST_MODE = "1";
process.env.SQUARE_LOCATION_ID = "LTH6Q7CDT9R0P";

const originalLoad = Module._load;
Module._load = function loadWithTestStubs(request, parent, isMain) {
  if (request === "dotenv") return { config: () => ({}) };
  if (request === "express") {
    const app = {
      set: () => app,
      use: () => app,
      get: () => app,
      post: () => app,
      patch: () => app,
      listen: () => app,
    };
    const express = () => app;
    express.json = () => (_req, _res, next) => next && next();
    express.static = () => (_req, _res, next) => next && next();
    return express;
  }
  if (request === "cors") return () => (_req, _res, next) => next && next();
  if (request === "nodemailer") return { createTransport: () => ({ sendMail: async () => ({}) }) };
  if (request === "exceljs") return { Workbook: class {} };
  if (request === "pdfkit") return class {};
  if (request === "@supabase/supabase-js") return { createClient: () => ({}) };
  if (request === "square") {
    return {
      Client: class {},
      Environment: { Sandbox: "sandbox", Production: "production" },
    };
  }
  return originalLoad(request, parent, isMain);
};

const {
  __testExports: {
    buildOwnerDrinkRevenueReport,
    buildOwnerReportPeriod,
    buildCatalogMenuAvailabilityItems,
    buildEventOnlineOrderingMenu,
    buildMenuAvailabilityFallbackItems,
    buildStaticOnlineOrderingMenu,
    mergeStaticOnlineOrderingMenuItems,
    cleanCustomerName,
    getSuspiciousPickupNameTickets,
    getCanonicalDrinkName,
    getFallbackDrinkImageUrl,
    getDisplayDrinkItems,
    getItemDrinkCategory,
    isCatalogObjectPresentAtLocation,
    isDeveloperLoginConfigured,
    isGoldiesEventMenuActive,
    isGoldiesEventMenuCategory,
    isKdsLoginConfigured,
    isOwnerLoginConfigured,
    normalizeSquareOrder,
    isFailedOnlyOrder, listSquarePaymentsPage, getPaidSquareOrderIds,
    fetchSquareOrders, fetchSquarePayments, fetchSquarePaymentOrders, describeFetchFailures, squareClient,
    parseCustomerNameFromNotes,
    resolveCatalogDrinkMenuCategory,
    resolveKdsTicketStatus,
    shouldSkipUnpaidOnlineOrder,
    isServiceOption,
  },
} = require("../server");

test("private logins fail closed when deployment credentials are absent", () => {
  assert.equal(isKdsLoginConfigured(), false);
  assert.equal(isOwnerLoginConfigured(), false);
  assert.equal(isDeveloperLoginConfigured(), false);
});

test("canonical drink names clean up Square edits without changing display style", () => {
  assert.equal(getCanonicalDrinkName("STRAWBERRY BANANA (16 OZ)"), "Strawberry Banana (16 oz)");
  assert.equal(getCanonicalDrinkName("STRAWBERRY MANGO (12 OZ KIDS)"), "Strawberry Mango (12 oz Kids)");
  assert.equal(getCanonicalDrinkName("STRAWMANGO"), "Refresher - Strawberry Mango");
  assert.equal(getCanonicalDrinkName("CHOCOLATE P/B BANANA (12 OZ KIDS)"), "Chocolate P/B Banana (12 oz Kids)");
  assert.equal(getCanonicalDrinkName("AMERICANO DECAF"), "Americano (DECAF)");
  assert.equal(getCanonicalDrinkName("Steamer"), "Steamer (Or Cold)");
});

test("sync audit flags active tickets with drink labels as pickup names", () => {
  const suspicious = getSuspiciousPickupNameTickets([
    {
      id: "1",
      orderNumber: "1001",
      customerName: "STRAWMANGO",
      status: "new",
    },
    {
      id: "2",
      orderNumber: "1002",
      customerName: "Claire",
      status: "making",
    },
  ]);

  assert.deepEqual(suspicious, [
    {
      id: "1",
      orderNumber: "1001",
      customerName: "STRAWMANGO",
      status: "new",
    },
  ]);
});

test("customer-name cleanup rejects drink names and all-caps menu codes", () => {
  assert.equal(cleanCustomerName("STRAWMANGO"), "");
  assert.equal(cleanCustomerName("STRAWBERRY BANANA"), "");
  assert.equal(cleanCustomerName("Refresher - Strawberry Mango"), "");
  assert.equal(cleanCustomerName("Christy"), "Christy");
  assert.equal(cleanCustomerName("Sheena Rae"), "Sheena Rae");
});

test("customer-name note fallback only accepts explicit customer labels", () => {
  assert.equal(parseCustomerNameFromNotes([{ note: "for STRAWMANGO" }]), "");
  assert.equal(parseCustomerNameFromNotes([{ note: "extra strawberry" }]), "");
  assert.equal(parseCustomerNameFromNotes([{ note: "Customer: Claire pickup at 9" }]), "Claire");
  assert.equal(parseCustomerNameFromNotes([{ note: "Name - Blake" }]), "Blake");
});

test("drink classification keeps smoothies and refreshers in drink reporting", () => {
  assert.equal(getItemDrinkCategory({ name: "STRAWBERRY (16 OZ)" }), "Smoothies");
  assert.equal(getItemDrinkCategory({ name: "STRAWBERRY BANANA (12 OZ KIDS)" }), "Smoothies");
  assert.equal(getItemDrinkCategory({ name: "STRAWBERRY MANGO (16 OZ)" }), "Smoothies");
  assert.equal(getItemDrinkCategory({ name: "MANGO (16 OZ)" }), "Smoothies");
  assert.equal(getItemDrinkCategory({ name: "anything", category: "SMOOTHIES" }), "Smoothies");
  assert.equal(getItemDrinkCategory({ name: "MATCHA LATTE" }), "Not Coffee");
  assert.equal(getItemDrinkCategory({ name: "CHAI LATTE" }), "Not Coffee");
  assert.equal(getItemDrinkCategory({ name: "Steamer" }), "Not Coffee");
  assert.equal(getItemDrinkCategory({ name: "STRAWMANGO" }), "Not Coffee");
  assert.equal(getItemDrinkCategory({ name: "CHERRY FIRECRACKER" }), "Not Coffee");
  assert.equal(getItemDrinkCategory({ name: "Muffin" }), null);
});

test("RAGBRAI event menu follows Goldie's Central Time shop day", () => {
  assert.equal(isGoldiesEventMenuActive(new Date("2026-07-20T04:59:59.000Z")), false);
  assert.equal(isGoldiesEventMenuActive(new Date("2026-07-20T05:00:00.000Z")), true);
  assert.equal(isGoldiesEventMenuActive(new Date("2026-07-21T04:59:59.000Z")), true);
  assert.equal(isGoldiesEventMenuActive(new Date("2026-07-21T05:00:00.000Z")), false);
  assert.equal(isGoldiesEventMenuCategory("RAGBRAI - BONE JAM 2026"), true);
  assert.equal(isGoldiesEventMenuCategory("RAGBRAI BONE JAM 2026"), true);
});

test("RAGBRAI category limits the menu without turning retail into drink tickets", () => {
  const eventCategoryNames = ["RAGBRAI - BONE JAM 2026"];
  const eventDrinks = [
    ["COLD BREW", "Coffee"],
    ["DRIP COFFEE", "Coffee"],
    ["ESPRESSO ONLY", "Coffee"],
    ["REFRESHER", "Not Coffee"],
    ["STRAWBERRY SMOOTHIE", "Smoothies"],
    ["VANILLA LATTE", "Coffee"],
  ];

  for (const [itemName, expectedCategory] of eventDrinks) {
    assert.equal(
      resolveCatalogDrinkMenuCategory({
        itemName,
        categoryNames: eventCategoryNames,
        eventMenuActive: true,
      }),
      expectedCategory
    );
  }

  assert.equal(
    resolveCatalogDrinkMenuCategory({
      itemName: "BONE JAM T-SHIRT",
      categoryNames: eventCategoryNames,
      eventMenuActive: true,
    }),
    ""
  );
  assert.equal(
    resolveCatalogDrinkMenuCategory({
      itemName: "LATTE",
      categoryNames: ["Coffee"],
      eventMenuActive: true,
    }),
    ""
  );
  assert.equal(
    resolveCatalogDrinkMenuCategory({
      itemName: "LATTE",
      categoryNames: ["Coffee"],
      eventMenuActive: false,
    }),
    "Coffee"
  );
  assert.equal(
    getItemDrinkCategory({ name: "BONE JAM T-SHIRT", category: "RAGBRAI - BONE JAM 2026" }),
    null
  );
});

test("RAGBRAI fallback ordering menu stays limited to the event selection", () => {
  const onlineNames = buildEventOnlineOrderingMenu()
    .flatMap((group) => group.items.map((item) => item.name));
  const kioskNames = buildEventOnlineOrderingMenu({ includeForHereOnly: true })
    .flatMap((group) => group.items.map((item) => item.name));

  assert.equal(onlineNames.length, 5);
  assert.equal(onlineNames.includes("Espresso Only"), false);
  assert.deepEqual(kioskNames, [
    "Cold Brew",
    "Drip Coffee",
    "Espresso Only",
    "Refresher",
    "Strawberry Smoothie",
    "Vanilla Latte",
  ]);
});

test("RAGBRAI display fallback stays limited to the event selection", () => {
  const eventItems = buildMenuAvailabilityFallbackItems({ eventMenuActive: true });

  assert.deepEqual(
    eventItems.map((item) => [item.itemName, item.category, item.price]),
    [
      ["Cold Brew", "Coffee", "$5.00"],
      ["Drip Coffee", "Coffee", "$5.00"],
      ["Espresso Only", "Coffee", "$3.00"],
      ["Vanilla Latte", "Coffee", "$5.00"],
      ["Refresher", "Not Coffee", "$5.00"],
      ["Strawberry Smoothie", "Smoothies", "$5.00"],
    ]
  );

  const regularItems = buildMenuAvailabilityFallbackItems({ eventMenuActive: false });
  assert.equal(regularItems.some((item) => item.itemName === "Americano"), true);
  assert.equal(regularItems.some((item) => item.itemName === "Espresso Only"), false);
});

test("availability and online ordering menus use current display names", () => {
  const availabilityItems = buildCatalogMenuAvailabilityItems([
    { name: "STRAWMANGO", displayName: "Refresher - Strawberry Mango", category: "Not Coffee", priceCents: 600 },
    { name: "CHERRY FIRECRACKER", displayName: "Cherry Firecracker", category: "", priceCents: 600 },
    { name: "STRAWBERRY BANANA (16 OZ)", displayName: "Strawberry Banana (16 oz)", category: "Smoothies", priceCents: 700 },
    { name: "AMERICANO DECAF", displayName: "Americano (DECAF)", category: "Coffee", priceCents: 325 },
  ]);

  assert.deepEqual(
    availabilityItems.map((item) => [item.itemName, item.category, item.price]),
    [
      ["Americano (DECAF)", "Coffee", "$3.25"],
      ["Cherry Firecracker", "Not Coffee", "$6.00"],
      ["Refresher - Strawberry Mango", "Not Coffee", "$6.00"],
      ["Strawberry Banana (16 oz)", "Smoothies", "$7.00"],
    ]
  );

  const unavailableKeys = new Set(["refresher strawberry mango"]);
  const staticOnlineMenu = buildStaticOnlineOrderingMenu({ unavailableKeys, includeForHereOnly: true });
  const staticNames = staticOnlineMenu.flatMap((group) => group.items.map((item) => item.name));

  assert.equal(staticNames.includes("Refresher - Strawberry Mango"), false);
  assert.equal(staticNames.includes("Steamer (Or Cold)"), true);
});

test("online ordering menu keeps known static drinks when Square omits one item", () => {
  const menu = mergeStaticOnlineOrderingMenuItems(
    [
      {
        category: "Coffee",
        items: [
          {
            id: "square-latte",
            name: "Latte",
            squareName: "LATTE",
            category: "Coffee",
            price: "$4.75",
            priceCents: 475,
            source: "square",
          },
        ],
      },
    ],
    { includeForHereOnly: true }
  );
  const items = menu.flatMap((group) => group.items.map((item) => [item.name, item.category, item.price]));

  assert.equal(items.some(([name]) => name === "Cherry Firecracker"), true);
  assert.equal(items.some(([name, category, price]) => name === "Cherry Firecracker" && category === "Not Coffee" && price === "$6.00"), true);
  assert.equal(items.filter(([name]) => name === "Latte").length, 1);
});

test("Square catalog location checks support expanded camelCase detail fields", () => {
  assert.equal(isCatalogObjectPresentAtLocation({ presentAtAllLocations: true }), true);
  assert.equal(isCatalogObjectPresentAtLocation({ presentAtLocationIds: ["LTH6Q7CDT9R0P"] }), true);
  assert.equal(isCatalogObjectPresentAtLocation({ presentAtLocationIds: ["OTHER_LOCATION"] }), false);
});

test("customer ordering filters Square service labels from drink additions", () => {
  assert.equal(isServiceOption({ name: "Hangin' Out" }), true);
  assert.equal(isServiceOption({ name: "Taking Off" }), true);
  assert.equal(isServiceOption({ name: "Vanilla" }), false);
});

test("custom owner report periods use Goldie's shop day boundaries", () => {
  const period = buildOwnerReportPeriod({
    range: "custom",
    startDate: "2026-05-01",
    endDate: "2026-05-01",
  });

  assert.equal(period.label, "May 1, 2026 - May 1, 2026");
  assert.equal(period.start.toISOString(), "2026-05-01T05:00:00.000Z");
  assert.equal(period.end.toISOString(), "2026-05-02T04:59:59.999Z");
  assert.equal(period.fileToken, "custom-2026-05-01-to-2026-05-01");
});

test("static customer ordering menu uses unique generated drink images", () => {
  const staticOnlineMenu = buildStaticOnlineOrderingMenu({ includeForHereOnly: true });
  const items = staticOnlineMenu.flatMap((group) => group.items);
  const imageUrls = items.map((item) => item.imageUrl);

  assert.equal(items.length, 30);
  assert.equal(new Set(imageUrls).size, imageUrls.length);
  assert.equal(
    imageUrls.every((url) => url.startsWith("/assets/drinks/generated/")),
    true
  );
  assert.equal(
    getFallbackDrinkImageUrl("Strawberry Banana (12 oz Kids)"),
    "/assets/drinks/generated/strawberry-banana-12-oz-kids.png"
  );
  assert.equal(
    getFallbackDrinkImageUrl("Strawberry Banana (16 oz)"),
    "/assets/drinks/generated/strawberry-banana-16-oz.png"
  );
  assert.equal(
    getFallbackDrinkImageUrl("Cherry Firecracker"),
    "/assets/drinks/generated/cherry-firecracker.png"
  );
});

test("orders-up display keeps individual drink done state", () => {
  const items = getDisplayDrinkItems({
    items: [
      {
        name: "STRAWBERRY MANGO (16 OZ)",
        qty: 1,
        category: "Smoothies",
        done: true,
      },
      {
        name: "Muffin",
        qty: 1,
        done: true,
      },
    ],
  });

  assert.deepEqual(items, [
    {
      name: "Strawberry Mango (16 oz)",
      qty: 1,
      modifiers: [],
      note: "",
      done: true,
    },
  ]);
});

test("Square order normalization keeps repeated identical drinks as separate KDS items", async () => {
  const ticket = await normalizeSquareOrder({
    id: "square-order-duplicate-drinks",
    orderNumber: "1042",
    createdAt: "2026-06-26T13:00:00.000Z",
    lineItems: [
      {
        uid: "same-square-line",
        catalogObjectId: "latte-variation",
        name: "Latte",
        quantity: "1",
      },
      {
        uid: "same-square-line",
        catalogObjectId: "latte-variation",
        name: "Latte",
        quantity: "1",
      },
    ],
  });

  assert.equal(ticket.items.length, 2);
  assert.deepEqual(ticket.items.map((item) => item.name), ["Latte", "Latte"]);
  assert.equal(new Set(ticket.items.map((item) => item.id)).size, 2);
  assert.deepEqual(ticket.items.map((item) => item.id), [
    "same-square-line__1",
    "same-square-line__2",
  ]);
});

test("brand-new completed Square drink orders still enter the active KDS queue", () => {
  const status = resolveKdsTicketStatus(
    null,
    {
      status: "completed",
      items: [{ name: "Drip", qty: 1, category: "Coffee" }],
    },
    {}
  );

  assert.equal(status, "new");
});

test("manual backfill keeps completed Square drink orders completed", () => {
  const status = resolveKdsTicketStatus(
    null,
    {
      status: "completed",
      items: [{ name: "Drip", qty: 1, category: "Coffee" }],
    },
    { refreshCompletedStatus: true }
  );

  assert.equal(status, "completed");
});

test("previously mis-saved completed Square drink orders reopen if KDS never completed them", () => {
  const status = resolveKdsTicketStatus(
    {
      status: "completed",
      raw_order: {
        state: "COMPLETED",
        kdsStatusEvents: [],
      },
    },
    {
      status: "completed",
      items: [{ name: "Drip", qty: 1, category: "Coffee" }],
    },
    {}
  );

  assert.equal(status, "new");
});

test("KDS-completed drink orders stay completed during Square sync", () => {
  const status = resolveKdsTicketStatus(
    {
      status: "completed",
      raw_order: {
        state: "COMPLETED",
        kdsStatusEvents: [{ status: "completed", at: "2026-06-26T13:00:00.000Z" }],
      },
    },
    {
      status: "completed",
      items: [{ name: "Drip", qty: 1, category: "Coffee" }],
    },
    {}
  );

  assert.equal(status, "completed");
});

test("unpaid DrinkFlow online checkout orders stay out of the KDS queue", () => {
  assert.equal(
    shouldSkipUnpaidOnlineOrder(
      {
        id: "online-order-1",
        source: { name: "DrinkFlow Online Orders" },
        metadata: { drinkflow_source: "online_ordering_beta" },
      },
      new Set()
    ),
    true
  );

  assert.equal(
    shouldSkipUnpaidOnlineOrder(
      {
        id: "online-order-1",
        source: { name: "DrinkFlow Online Orders" },
        metadata: { drinkflow_source: "online_ordering_beta" },
      },
      new Set(["online-order-1"])
    ),
    false
  );
});

test("owner report separates drink revenue from non-drink add-on signals", () => {
  const report = buildOwnerDrinkRevenueReport(
    [
      {
        square_order_id: "order-1",
        order_number: "1001",
        customer_name: "Claire",
        created_at: "2026-05-08T14:00:00.000Z",
        raw_order: {
          lineItems: [
            {
              uid: "line-1",
              name: "STRAWBERRY BANANA (16 OZ)",
              quantity: "1",
              totalMoney: { amount: 700 },
              totalTaxMoney: { amount: 50 },
            },
            {
              uid: "line-2",
              name: "Muffin",
              quantity: "2",
              totalMoney: { amount: 800 },
              totalTaxMoney: { amount: 60 },
            },
          ],
        },
      },
      {
        square_order_id: "order-2",
        order_number: "1002",
        customer_name: "Blake",
        created_at: "2026-05-08T15:00:00.000Z",
        raw_order: {
          lineItems: [
            {
              uid: "line-3",
              name: "Latte",
              quantity: "2",
              totalMoney: { amount: 1200 },
              totalTaxMoney: { amount: 90 },
            },
          ],
        },
      },
    ],
    new Date("2026-05-08T00:00:00.000Z"),
    new Date("2026-05-09T00:00:00.000Z")
  );

  assert.equal(report.orderCount, 2);
  assert.equal(report.totalUnits, 3);
  assert.equal(report.totalCollected, "$19.00");
  assert.equal(report.nonDrinkTotal, "$8.00");
  assert.equal(report.drinkOrdersWithNonDrinkItems, 1);
  assert.equal(report.drinkOrderNonDrinkAttachmentRate, 50);
  assert.equal(report.totalsByName[0].name, "Latte");
  assert.equal(report.totalsByName[0].units, 2);
});


test("automatic Square fetch keeps valid locations when a separate location or payment lookup returns 400", async () => {
  const errors = [];
  const goodLocation = process.env.SQUARE_LOCATION_ID;
  squareClient.locationsApi = { listLocations: async () => ({ result: { locations: [{ id: goodLocation }, { id: "fixture-bad-location" }] } }) };
  squareClient.ordersApi = {
    searchOrders: async ({ locationIds }) => {
      if (locationIds[0] !== goodLocation) throw new Error("Response status code was not ok: 400.");
      return { result: { orders: [{ id: "valid-order" }] } };
    },
    retrieveOrder: async (id) => {
      if (id === "bad-order") throw new Error("Response status code was not ok: 400.");
      return { result: { order: { id } } };
    },
  };
  const request = async (url) => {
    if (url.searchParams.get("location_id") !== goodLocation) return { ok: false, status: 400 };
    return { ok: true, json: async () => ({ payments: [
      { id: "payment-1", order_id: "bad-order", status: "COMPLETED" },
      { id: "payment-2", order_id: "another-good-order", status: "COMPLETED" },
      { id: "payment-3", order_id: "valid-order", status: "APPROVED" },
    ] }) };
  };
  try {
    const orders = await fetchSquareOrders({ fetchErrors: errors });
    const pays = await fetchSquarePayments({ fetchErrors: errors, request });
    const paymentOrders = await fetchSquarePaymentOrders(pays, { fetchErrors: errors, knownOrderIds: orders.map(order => order.id) });
    assert.deepEqual(orders.map(order => order.id), ["valid-order"]);
    assert.deepEqual(paymentOrders.map(order => order.id), ["another-good-order"]);
    assert.equal(errors.length, 3);
    assert.match(describeFetchFailures(errors), /order search \(HTTP 400\): 1/);
    assert.match(describeFetchFailures(errors), /payment list \(HTTP 400\): 1/);
    assert.match(describeFetchFailures(errors), /order retrieval \(HTTP 400\): 1/);
    await assert.rejects(fetchSquareOrders({ strict: true }), /status code was not ok: 400/);
  } finally {
    delete squareClient.locationsApi; delete squareClient.ordersApi;
  }
});

test("payments use a clean URL, preserve the cursor, and continue after a page of declines", async () => {
  const seen = [];
  const cursor = "opaque+value/with=and%&";
  const request = async (url, init) => {
    assert.equal(url.pathname, "/v2/payments");
    assert.equal(init.method, "GET");
    assert.equal(init.redirect, "error");
    assert.ok(init.signal);
    assert.ok(init.headers["Square-Version"]);
    assert.equal(url.search.includes("&&"), false);
    assert.equal(url.search.endsWith("&"), false);
    assert.equal(url.searchParams.get("location_id"), process.env.SQUARE_LOCATION_ID);
    assert.equal(url.searchParams.get("limit"), "100");
    assert.equal(url.searchParams.get("sort_order"), "DESC");
    assert.ok(url.searchParams.has("begin_time") && url.searchParams.has("end_time"));
    assert.equal(url.searchParams.has("cursor"), seen.length > 0);
    seen.push(url.searchParams.get("cursor"));
    if (seen.length === 1) return { ok: true, json: async () => ({
      payments: Array.from({ length: 100 }, (_, i) => ({ id: "declined-" + i, status: "FAILED" })),
      cursor,
    }) };
    return { ok: true, json: async () => ({ payments: [
      { id: "paid", order_id: "valid", status: "COMPLETED", team_member_id: "staff", amount_money: { amount: 450 } },
      { id: "canceled", order_id: "skip", status: "CANCELED" },
    ] }) };
  };
  squareClient.locationsApi = { listLocations: async () => ({ result: { locations: [] } }) };
  try {
    const results = await fetchSquarePayments({ strict: true, request });
    assert.deepEqual(seen, [null, cursor]);
    assert.equal(results.length, 1);
    assert.equal(results[0].orderId, "valid");
    assert.equal(results[0].teamMemberId, "staff");
    assert.equal(results[0].amountMoney.amount, 450);
    assert.deepEqual([...getPaidSquareOrderIds(results)], ["valid"]);
    assert.equal(getPaidSquareOrderIds([{ orderId: "missing" }, { orderId: "pending", status: "PENDING" }]).size, 0);
    await assert.rejects(fetchSquarePayments({ strict: true, request: async () => ({
      ok: true, json: async () => ({cursor})
    }) }), /Repeated Square payment cursor/);
  } finally {
    delete squareClient.locationsApi;
  }
});

test("the payment reader reports a redacted HTTP error and rejects malformed responses", async () => {
  const options = { startAt: new Date(0), endAt: new Date(1000), locationId: "fixture", limit: 10 };
  await assert.rejects(listSquarePaymentsPage(options, async url => {
    assert.equal(url.searchParams.get("limit"), "10");
    return { ok: false, status: 400, json: async () => ({ errors: [{ detail: "private fixture" }] }) };
  }), { message: "Square payment list HTTP 400", statusCode: 400 });
  for (const bad of [null, [], { errors: [{}] }, { payments: "oops" }, { payments: [{ id: "missing-status" }] }]) {
    await assert.rejects(listSquarePaymentsPage(options, async () => ({ok: true, json: async () => bad})), /Invalid Square/);
  }
});

test("failed-only orders do not inflate owner totals or hide a valid retry", () => {
  const declined = { type: "CARD", cardDetails: { status: "FAILED" } };
  const cash = { type: "CASH" };
  const captured = { type: "CARD", cardDetails: { status: "CAPTURED" } };
  assert.equal(isFailedOnlyOrder({ tenders: [declined, declined] }), true);
  assert.equal(isFailedOnlyOrder({ tenders: [{card_details: {status: "VOIDED"}}] }), true);
  assert.equal(isFailedOnlyOrder({ state: "CANCELED" }), true);
  for (const tenders of [[], [cash], [declined, captured], [declined, cash], [{ cardDetails: { status: "AUTHORIZED" } }]]) {
    assert.equal(isFailedOnlyOrder({ tenders }), false);
  }
  const orders = [[declined], [declined, cash], [captured]].map((tenders, i) => ({
    square_order_id: "fixture-" + i, created_at: "2026-01-01T15:00:00Z",
    raw_order: { tenders, lineItems: [{ name: "Latte", quantity: "1", totalMoney: { amount: 450 } }] },
  }));
  const report = buildOwnerDrinkRevenueReport(orders, new Date("2026-01-01"), new Date("2026-01-02"));
  assert.equal(report.orderCount, 2);
  assert.equal(report.totalCollectedCents, 900);
});
