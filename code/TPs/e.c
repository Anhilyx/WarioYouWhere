#include <stdio.h>

#define COIN_TYPES 8
#define TARGET_CENTS 1235
#define N_SOLUTIONS 3
#define EXTRA_COINS_ALLOWED 5
#define INF 1000000000

static const int coin_values[COIN_TYPES] = {200, 100, 50, 20, 10, 5, 2, 1};
static const int coin_limits[COIN_TYPES] = {3, 7, 21, 2, 4, 17, 3, 14};
static int selected[N_SOLUTIONS][COIN_TYPES];
static int candidate[COIN_TYPES];
static int best_candidate[COIN_TYPES];
static int best_distance;
static int best_coin_count;
static int candidate_coin_limit;

static int find_optimal_composition(int result[COIN_TYPES])
{
    int minimum[COIN_TYPES + 1][TARGET_CENTS + 1];
    int chosen[COIN_TYPES + 1][TARGET_CENTS + 1];

    for (int i = 0; i <= COIN_TYPES; i++)
        for (int amount = 0; amount <= TARGET_CENTS; amount++)
        {
            minimum[i][amount] = INF;
            chosen[i][amount] = 0;
        }
    minimum[0][0] = 0;

    for (int i = 0; i < COIN_TYPES; i++)
        for (int amount = 0; amount <= TARGET_CENTS; amount++)
            if (minimum[i][amount] != INF)
                for (int count = 0; count <= coin_limits[i]; count++)
                {
                    const int next_amount = amount + count * coin_values[i];
                    if (next_amount > TARGET_CENTS)
                        break;
                    const int next_count = minimum[i][amount] + count;
                    if (next_count < minimum[i + 1][next_amount])
                    {
                        minimum[i + 1][next_amount] = next_count;
                        chosen[i + 1][next_amount] = count;
                    }
                }

    if (minimum[COIN_TYPES][TARGET_CENTS] == INF)
        return INF;

    int remaining = TARGET_CENTS;
    for (int i = COIN_TYPES; i > 0; i--)
    {
        result[i - 1] = chosen[i][remaining];
        remaining -= result[i - 1] * coin_values[i - 1];
    }
    return minimum[COIN_TYPES][TARGET_CENTS];
}

static int distance_from_selected(const int solution[], int selected_count)
{
    int minimum_distance = INF;
    for (int s = 0; s < selected_count; s++)
    {
        int distance = 0;
        for (int i = 0; i < COIN_TYPES; i++)
        {
            int difference = solution[i] - selected[s][i];
            if (difference < 0)
                difference = -difference;
            distance += difference;
        }
        if (distance < minimum_distance)
            minimum_distance = distance;
    }
    return minimum_distance;
}

static void choose_diverse_solution(int index, int remaining, int used_coins,
                                    int selected_count)
{
    if (index == COIN_TYPES)
    {
        if (remaining == 0)
        {
            const int distance = distance_from_selected(candidate, selected_count);
            if (distance > best_distance)
            {
                best_distance = distance;
                best_coin_count = used_coins;
                for (int i = 0; i < COIN_TYPES; i++)
                    best_candidate[i] = candidate[i];
            }
        }
        return;
    }

    const int max_by_amount = remaining / coin_values[index];
    const int max_count = coin_limits[index] < max_by_amount
                              ? coin_limits[index]
                              : max_by_amount;
    for (int count = 0; count <= max_count; count++)
    {
        if (used_coins + count > candidate_coin_limit)
            break;
        candidate[index] = count;
        choose_diverse_solution(index + 1,
                                remaining - count * coin_values[index],
                                used_coins + count, selected_count);
    }
}

int main(void)
{
    const int optimal_count = find_optimal_composition(selected[0]);
    if (optimal_count == INF)
    {
        printf("No solution for the target amount.\n");
        return 1;
    }

    int solution_count = 1;
    candidate_coin_limit = optimal_count + EXTRA_COINS_ALLOWED;

    while (solution_count < N_SOLUTIONS)
    {
        best_distance = -1;
        best_coin_count = INF;
        choose_diverse_solution(0, TARGET_CENTS, 0, solution_count);
        if (best_distance <= 0)
            break;

        for (int i = 0; i < COIN_TYPES; i++)
            selected[solution_count][i] = best_candidate[i];
        solution_count++;
    }

    printf("Found %d diverse solutions (target %.2f euros).\n",
           solution_count, TARGET_CENTS / 100.0);
    printf("Alternatives may use up to %d more coins than the optimum.\n",
           EXTRA_COINS_ALLOWED);
    for (int s = 0; s < solution_count; s++)
    {
        int total = 0;
        printf("Solution %d: ", s + 1);
        for (int i = 0; i < COIN_TYPES; i++)
        {
            printf("%d x %.2f", selected[s][i], coin_values[i] / 100.0);
            if (i + 1 < COIN_TYPES)
                printf(", ");
            total += selected[s][i];
        }
        printf(" (total: %d coins)\n", total);
    }
    return 0;
}
