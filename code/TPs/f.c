#include <limits.h>
#include <stdio.h>

#define COIN_TYPES 8
#define TARGET_CENTS 1235
#define TABU_COUNT 1

static const int coin_values[COIN_TYPES] = {200, 100, 50, 20, 10, 5, 2, 1};
static const int coin_limits[COIN_TYPES] = {3, 7, 21, 2, 4, 17, 3, 14};
static int current[COIN_TYPES];
static int best[COIN_TYPES];
static int best_coin_count = INT_MAX;

static int is_tabu(const int solution[],
                   const int tabu_list[][COIN_TYPES], int tabu_count)
{
    for (int t = 0; t < tabu_count; t++)
    {
        int equal = 1;
        for (int i = 0; i < COIN_TYPES; i++)
            if (solution[i] != tabu_list[t][i])
            {
                equal = 0;
                break;
            }
        if (equal)
            return 1;
    }
    return 0;
}

static void find_best_non_tabu(int index, int remaining, int used_coins,
                               const int tabu_list[][COIN_TYPES], int tabu_count)
{
    if (index == COIN_TYPES)
    {
        if (remaining == 0 && used_coins < best_coin_count &&
            !is_tabu(current, tabu_list, tabu_count))
        {
            best_coin_count = used_coins;
            for (int i = 0; i < COIN_TYPES; i++)
                best[i] = current[i];
        }
        return;
    }

    const int max_by_amount = remaining / coin_values[index];
    const int max_count = coin_limits[index] < max_by_amount
                              ? coin_limits[index]
                              : max_by_amount;
    for (int count = 0; count <= max_count; count++)
    {
        current[index] = count;
        find_best_non_tabu(index + 1,
                           remaining - count * coin_values[index],
                           used_coins + count, tabu_list, tabu_count);
    }
}

int main(void)
{
    /* The search will avoid this valid composition. */
    const int tabu_list[TABU_COUNT][COIN_TYPES] = {
        {3, 6, 0, 1, 1, 1, 0, 0}
    };

    find_best_non_tabu(0, TARGET_CENTS, 0, tabu_list, TABU_COUNT);

    if (best_coin_count == INT_MAX)
    {
        printf("No solution outside the tabu list was found.\n");
        return 1;
    }

    printf("Best solution outside the tabu list (%d coins):\n", best_coin_count);
    for (int i = 0; i < COIN_TYPES; i++)
        printf("%d x %.2f euros\n", best[i], coin_values[i] / 100.0);
    return 0;
}
