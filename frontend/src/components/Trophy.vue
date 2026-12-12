<script setup lang="ts">
import { faTrophy } from '@fortawesome/free-solid-svg-icons';
import { FontAwesomeIcon } from '@fortawesome/vue-fontawesome';
</script>

<template>
  <span class="icon">
    <font-awesome-icon class="trophy" :icon="faTrophy" />
  </span>
</template>

<style scoped lang="scss">
svg.trophy * {
  fill: gold;

  animation: grow 5s ease-in-out infinite;
  transform-origin: center;
  @keyframes grow {
    0% {
      transform: scale(1);
    }
    10% {
      transform: scale(2) rotate(-10deg);
    }
    25% {
      transform: scale(1);
    }
  }
}
</style>
