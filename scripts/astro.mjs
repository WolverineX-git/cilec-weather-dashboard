// Keep local tooling state inside the checkout, including on restricted Windows.
process.env.ASTRO_TELEMETRY_DISABLED = '1';
await import('../node_modules/astro/astro.js');
