<script setup>
const code = `// examples/solar-system.tmcpp — the Sun's corona
folder "Solar corona" {
  G_a(x, y) = arctan(y - G_y, x - G_x)
  G_w(x, y) = 1 + 0.035 sin(9 G_a(x, y) + 0.7) + 0.065 cos(3 G_a(x, y) - 0.9)
  sqrt((x - G_x)^2 + (y - G_y)^2) < G_r * [3.4, 3.21 ... 1.12] * G_w(x, y) #d95726 fill 0.028
  sqrt((x - G_x)^2 + (y - G_y)^2) < G_r * [2.22, 2.12 ... 1.02] * G_w(x, y) #f18532 fill 0.058
  sqrt((x - G_x)^2 + (y - G_y)^2) < G_r * [1.35, 1.31 ... 0.99] * G_w(x, y) #ffa850 fill 0.09
}`

const image = new URL('../../../docs/solar-system.png', import.meta.url).href
</script>

<template>
  <section class="hero-demo">
    <div class="hero-demo-card">
      <div class="hero-demo-label">TMC++</div>
      <pre class="hero-demo-code"><code>{{ code }}</code></pre>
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
  margin: 0;
  padding: 16px 20px;
  overflow-x: auto;
  font-family: var(--vp-font-family-mono);
  font-size: 13px;
  line-height: 1.7;
  color: var(--vp-c-text-1);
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
