<script setup lang="ts">
import useApiClient from '@/composables/api-client.ts';
import { computed, ref } from 'vue';
import type { ScoreAggregator } from '#shared/BattleResult.ts';
import { useTeamStore } from '@/stores/teams.ts';
import Trophy from '@/components/Trophy.vue';
import { FontAwesomeIcon } from '@fortawesome/vue-fontawesome';
import { faTrophy } from '@fortawesome/free-solid-svg-icons';
import { max, min } from 'lodash';

const apiClient = useApiClient();

const teamsWithScores = ref<Record<string, ScoreAggregator>>({});
(async () => {
  teamsWithScores.value = await apiClient.getTeamsWithScores();
})();

declare type Sorting =
  | 'name'
  | 'wins'
  | 'losses'
  | 'beaten'
  | 'avgWinTurns'
  | 'winLossRatio'
  | 'authorName';

const direction = ref<'asc' | 'desc'>('desc');
const sorting = ref<Sorting>('winLossRatio');

const sortedTeams = computed(() => {
  const teams = Object.values(teamsWithScores.value).sort((a, b) => {
    switch (sorting.value) {
      case 'name':
        return a.name.localeCompare(b.name);
      case 'wins':
        return a.numWins - b.numWins;
      case 'losses':
        return a.numLosses - b.numLosses;
      case 'beaten':
        return a.numBeatenTeams - b.numBeatenTeams;
      case 'avgWinTurns':
        return a.avgWinTurns - b.avgWinTurns;
      case 'winLossRatio':
        return a.winLossRatio - b.winLossRatio;
      case 'authorName':
        return a.authorName.localeCompare(b.authorName);
      default:
        return 0;
    }
  });
  if (direction.value === 'desc') teams.reverse();
  return teams;
});

const teamStore = useTeamStore();

function sortBy(newSorting: Sorting) {
  const currentSorting = sorting.value;
  if (currentSorting === newSorting) direction.value = direction.value === 'asc' ? 'desc' : 'asc';
  else direction.value = 'desc';
  sorting.value = newSorting;
}

const isAscending = computed(() => direction.value === 'asc');

const bestWinLossRatio = computed(() =>
  max(Object.values(teamsWithScores.value).map((t) => t.winLossRatio)),
);
const mostWins = computed(() => max(Object.values(teamsWithScores.value).map((t) => t.numWins)));
const fewestLosses = computed(() =>
  min(Object.values(teamsWithScores.value).map((t) => t.numLosses)),
);
const mostBeatenTeams = computed(() =>
  max(Object.values(teamsWithScores.value).map((t) => t.numBeatenTeams)),
);
const fastestAvgWinTurns = computed(() =>
  min(
    Object.values(teamsWithScores.value)
      .map((t) => t.avgWinTurns)
      .filter((n) => n > 0),
  ),
);
</script>

<template>
  <div class="container">
    <table class="table">
      <thead>
        <tr>
          <th>
            <a :class="{ sorting: sorting === 'name', desc: !isAscending }" @click="sortBy('name')"
              >Team</a
            >
          </th>
          <th>
            <a :class="{ sorting: sorting === 'wins', desc: !isAscending }" @click="sortBy('wins')"
              >Wins</a
            >
          </th>
          <th>
            <a
              :class="{ sorting: sorting === 'losses', desc: !isAscending }"
              @click="sortBy('losses')"
              >Losses</a
            >
          </th>
          <th>
            <a
              :class="{ sorting: sorting === 'winLossRatio', desc: !isAscending }"
              @click="sortBy('winLossRatio')"
              >Win/Loss Ratio</a
            >
          </th>
          <th>
            <a
              :class="{ sorting: sorting === 'beaten', desc: !isAscending }"
              @click="sortBy('beaten')"
              >Beaten</a
            >
          </th>
          <th>
            <a
              :class="{ sorting: sorting === 'avgWinTurns', desc: !isAscending }"
              @click="sortBy('avgWinTurns')"
              >Avg. Win Turns</a
            >
          </th>
          <!-- authorName -->
          <th>
            <a
              :class="{ sorting: sorting === 'authorName', desc: !isAscending }"
              @click="sortBy('authorName')"
              >Author</a
            >
          </th>
        </tr>
      </thead>
      <tbody>
        <tr
          v-for="team in sortedTeams"
          :key="team.name"
          :style="{
            '--team-color': team.color,
            '--contrasting-color': teamStore.contrastingColor(team.color),
          }"
        >
          <td>
            <span class="button is-static is-small_ name is-fullwidth">{{ team.name }}</span>
          </td>
          <td><Trophy v-if="mostWins === team.numWins" />{{ team.numWins }}</td>
          <td><Trophy v-if="fewestLosses === team.numLosses" />{{ team.numLosses }}</td>
          <td>
            <Trophy v-if="bestWinLossRatio === team.winLossRatio" />
            {{ Math.round(team.winLossRatio * 100) }}%
          </td>
          <td>
            <Trophy v-if="mostBeatenTeams === team.numBeatenTeams" />{{ team.numBeatenTeams }}
          </td>
          <td>
            <Trophy v-if="fastestAvgWinTurns === team.avgWinTurns" />{{
              Math.round(team.avgWinTurns)
            }}
          </td>
          <td>{{ team.authorName }}</td>
        </tr>
      </tbody>
    </table>
  </div>
</template>

<style scoped lang="scss">
.table {
  th {
    ::selection {
      background: transparent;
    }
    a {
      // Styling for sorted column
      &.sorting {
        font-weight: bold;
        &::before {
          content: '⇓';
          // thicken up the arrow a bit
          text-shadow: 0 0 1px white;
        }
        &.desc::before {
          content: '⇑';
        }
      }
    }
  }

  .name {
    background-color: var(--team-color) !important;
    color: var(--contrasting-color) !important;
  }
}
</style>
