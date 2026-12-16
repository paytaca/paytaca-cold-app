<template>
  <div class="signing-guide">
    <div class="pc-section-label">{{ $t('home.guide.title') }}</div>
    <ol class="signing-guide__list">
      <li>
        <span class="signing-guide__step">1</span>
        <span>{{ $t('home.guide.step_scan') }}</span>
      </li>
      <li>
        <span class="signing-guide__step">2</span>
        <span>{{ $t('home.guide.step_review') }}</span>
      </li>
      <li>
        <span class="signing-guide__step">3</span>
        <span>{{ $t('home.guide.step_sign') }}</span>
      </li>
    </ol>
  </div>
</template>

<style scoped>
.signing-guide__list {
  list-style: none;
  margin: 12px 0 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 11px;
}

.signing-guide__list li {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  font-size: 13px;
  line-height: 1.45;
  color: var(--pc-text-muted);
}

.signing-guide__step {
  width: 22px;
  height: 22px;
  border-radius: 50%;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  font-size: 11px;
  font-weight: 500;
  color: #fff;
  background: var(--pc-gradient);
  flex: none;
}
</style>
