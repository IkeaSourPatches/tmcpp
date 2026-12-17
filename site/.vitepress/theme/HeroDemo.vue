<script setup>

const image = new URL('../../../docs/solar-system.png', import.meta.url).href
</script>

<template>
  <section class="hero-demo">
    <div class="hero-demo-card">
      <div class="hero-demo-label">TMC++</div>
      <div class="hero-demo-code"><slot /></div>
    </div>
    <figure class="hero-demo-figure">
      <img
        class="hero-demo-image"
        :src="image"
        alt="The solar system drawn in 3D with equations in TMC++"
      />
      <figcaption>
        <code>examples/solar-system.tmcpp</code> — the planets on their real JPL
        orbits, ray-cast against the Sun, rendered in real Desmos.
      </figcaption>
    </figure>
  </section>
</template>

<style scoped>
.hero-demo {
  display: grid;
  grid-template-columns: minmax(0, 1.05fr) minmax(0, 0.95fr);
  gap: 24px;
  align-items: center;
  margin: 48px auto;
}

.hero-demo-card {
  border: 1px solid var(--vp-c-divider);
  border-radius: 12px;
  overflow: hidden;
  background: var(--vp-code-block-bg);
}

.hero-demo-label {
  padding: 9px 16px;
  font-size: 12px;
  font-weight: 600;
  letter-spacing: 0.06em;
  text-transform: uppercase;
  color: var(--vp-c-text-2);
  border-bottom: 1px solid var(--vp-c-divider);
  font-family: var(--vp-font-family-mono);
}

.hero-demo-code {
  font-size: 13px;
}

/* The highlighted block from index.md: flush inside the card, which has its own label. */
.hero-demo-code :deep(div[class*='language-']) {
  margin: 0 !important;
  border-radius: 0;
  background: transparent;
}
.hero-demo-code :deep(span.lang) {
  display: none;
}

.hero-demo-figure {
  margin: 0;
}

.hero-demo-image {
  display: block;
  width: 100%;
  height: auto;
  border: 1px solid var(--vp-c-divider);
  border-radius: 12px;
}

.hero-demo-figure figcaption {
  margin-top: 10px;
  font-size: 13px;
  line-height: 1.6;
  color: var(--vp-c-text-2);
  text-align: center;
}

@media (max-width: 719px) {
  .hero-demo {
    grid-template-columns: 1fr;
  }
}
</style>
