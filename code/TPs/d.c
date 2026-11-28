#include <stdio.h>

#define COIN_TYPES 8
#define TARGET_CENTS 1235
#define INF 1000000000

static const int coin_values[COIN_TYPES] = {200, 100, 50, 20, 10, 5, 2, 1};
static const int coin_limits[COIN_TYPES] = {3, 7, 21, 2, 4, 17, 3, 14};

int main(void)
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
    {
        printf("No solution for %.2f euros with the available coin stocks.\n",
               TARGET_CENTS / 100.0);
        return 1;
    }

    int composition[COIN_TYPES];
    int remaining = TARGET_CENTS;
    for (int i = COIN_TYPES; i > 0; i--)
    {
        composition[i - 1] = chosen[i][remaining];
        remaining -= composition[i - 1] * coin_values[i - 1];
    }

    printf("Best composition for %.2f euros (%d coins):\n",
           TARGET_CENTS / 100.0, minimum[COIN_TYPES][TARGET_CENTS]);
    for (int i = 0; i < COIN_TYPES; i++)
        printf("%d x %.2f euros\n", composition[i], coin_values[i] / 100.0);

    return 0;
}
