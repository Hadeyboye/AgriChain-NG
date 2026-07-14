// AgriChain NG — OpenAPI 3.0 specification (served at /api/openapi.json)
export const openapi = {
  openapi: '3.0.3',
  info: {
    title: 'AgriChain NG API',
    version: '1.0.0',
    description:
      'AI-powered post-harvest agritech supply-chain platform for Nigeria. Harvest logging, spoilage prediction, marketplace matching, logistics/cold-chain, traceability, and fintech (Paystack) integrations.',
    contact: { name: 'AgriChain NG', url: 'https://agrichain-ng.pages.dev' },
  },
  servers: [{ url: '/', description: 'current host' }],
  tags: [
    { name: 'Auth' }, { name: 'Harvests' }, { name: 'Marketplace' },
    { name: 'Logistics' }, { name: 'Traceability' }, { name: 'Fintech' },
    { name: 'USSD' }, { name: 'Admin' }, { name: 'Reference' },
  ],
  paths: {
    '/api/health': { get: { tags: ['Reference'], summary: 'Health check', responses: { '200': { description: 'OK' } } } },
    '/api/auth/register': {
      post: {
        tags: ['Auth'], summary: 'Register a user (requires NDPR consent)',
        requestBody: { required: true, content: { 'application/json': { schema: { $ref: '#/components/schemas/Register' } } } },
        responses: { '200': { description: 'Created with token' }, '400': { description: 'Validation error' } },
      },
    },
    '/api/auth/login': { post: { tags: ['Auth'], summary: 'Login by phone', responses: { '200': { description: 'Token' } } } },
    '/api/auth/verify-bvn': { post: { tags: ['Auth'], summary: 'Store hashed BVN for verification' } },
    '/api/harvests': {
      get: { tags: ['Harvests'], summary: 'List harvests', parameters: [{ name: 'farmer_id', in: 'query', schema: { type: 'integer' } }, { name: 'status', in: 'query', schema: { type: 'string' } }] },
      post: { tags: ['Harvests'], summary: 'Log a harvest (computes spoilage risk)', requestBody: { content: { 'application/json': { schema: { $ref: '#/components/schemas/Harvest' } } } } },
    },
    '/api/harvests/{id}': { get: { tags: ['Harvests'], summary: 'Get harvest + live spoilage + trace' } },
    '/api/harvests/predict': { post: { tags: ['Harvests'], summary: 'Ad-hoc spoilage prediction (what-if)' } },
    '/api/market/listings': {
      get: { tags: ['Marketplace'], summary: 'Active listings (urgency-ranked)' },
      post: { tags: ['Marketplace'], summary: 'Create a listing' },
    },
    '/api/market/match': { post: { tags: ['Marketplace'], summary: 'Smart buyer matching' } },
    '/api/market/orders': { get: { tags: ['Marketplace'], summary: 'List orders' }, post: { tags: ['Marketplace'], summary: 'Place order' } },
    '/api/logistics/match': { post: { tags: ['Logistics'], summary: 'Match transporters (cold-chain aware)' } },
    '/api/logistics/shipments': { post: { tags: ['Logistics'], summary: 'Create shipment' } },
    '/api/logistics/shipments/{id}': { patch: { tags: ['Logistics'], summary: 'Update shipment status' } },
    '/api/trace/{ref}': { get: { tags: ['Traceability'], summary: 'Public farm-to-fork lookup by QR/ref' } },
    '/api/trace/{ref}/events': { post: { tags: ['Traceability'], summary: 'Add trace event' } },
    '/api/fintech/pay/init': { post: { tags: ['Fintech'], summary: 'Init Paystack escrow payment' } },
    '/api/fintech/pay/verify': { post: { tags: ['Fintech'], summary: 'Verify payment' } },
    '/api/fintech/insurance/quote': { post: { tags: ['Fintech'], summary: 'Risk-based micro-insurance quote' } },
    '/api/fintech/insurance/buy': { post: { tags: ['Fintech'], summary: 'Buy insurance policy' } },
    '/api/admin/analytics': { get: { tags: ['Admin'], summary: 'Platform analytics' } },
    '/api/admin/impact': { get: { tags: ['Admin'], summary: 'Loss-prevention impact metrics' } },
    '/api/ref/crops': { get: { tags: ['Reference'], summary: 'Crop catalogue with perishability' } },
    '/api/ref/states': { get: { tags: ['Reference'], summary: 'Nigerian states' } },
    '/api/ref/prices': { get: { tags: ['Reference'], summary: 'Market price snapshots' } },
    '/ussd': { post: { tags: ['USSD'], summary: "Africa's Talking USSD callback (form-encoded)" } },
  },
  components: {
    schemas: {
      Register: {
        type: 'object', required: ['phone', 'full_name', 'consent_ndpr'],
        properties: {
          phone: { type: 'string', example: '+2348030000010' },
          full_name: { type: 'string' },
          role: { type: 'string', enum: ['farmer', 'buyer', 'transporter', 'aggregator', 'admin'] },
          language: { type: 'string', enum: ['en', 'ha', 'yo', 'ig', 'pcm'] },
          state_id: { type: 'integer' }, lga: { type: 'string' },
          consent_ndpr: { type: 'boolean' },
        },
      },
      Harvest: {
        type: 'object', required: ['farmer_id', 'crop_id', 'quantity', 'harvest_date'],
        properties: {
          farmer_id: { type: 'integer' }, crop_id: { type: 'integer' },
          quantity: { type: 'number' }, quality_grade: { type: 'string', enum: ['A', 'B', 'C'] },
          harvest_date: { type: 'string', format: 'date' }, state_id: { type: 'integer' }, lga: { type: 'string' },
          storage_type: { type: 'string', enum: ['ambient', 'shaded', 'ventilated', 'cold'] },
          temp_c: { type: 'number' }, humidity: { type: 'integer' },
        },
      },
    },
  },
} as const
