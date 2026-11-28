#include <stdio.h>

static int calculate_composition(const double coins[], const int coin_count, double amount, int composition[])
{
    int total_coins = 0;

    for (int i = 0; i < coin_count; i++)
    {
        composition[i] = (int)(amount / coins[i] + 1e-9);
        amount -= composition[i] * coins[i];
        total_coins += composition[i];
    }

    return total_coins;
}

static void display_composition(const double coins[], const int coin_count, const double amount)
{
    int composition[coin_count];
    const int total_coins = calculate_composition(coins, coin_count, amount, composition);

    printf("Composition for %.2f:\n", amount);
    for (int i = 0; i < coin_count; i++)
    {
        printf("%d x %.2f\n", composition[i], coins[i]);
    }
    printf("Total coins: %d\n", total_coins);
}

static int generate_graph_data(const double coins[], const int coin_count, const double amount)
{
    FILE* csv = fopen("results.csv", "w");
    if (csv == NULL)
    {
        perror("Could not create results.csv");
        return 1;
    }

    fprintf(csv, "available_coin_types;iterations;total_coins\n");

    for (int first_coin = 0; first_coin < coin_count; first_coin++)
    {
        const int available_coin_count = coin_count - first_coin;
        int composition[available_coin_count];
        const int total_coins = calculate_composition(coins + first_coin, available_coin_count, amount, composition);

        fprintf(csv, "%d;%d;%d\n", available_coin_count, available_coin_count, total_coins);
    }

    fclose(csv);
    printf("Results saved to results.csv\n");
    return 0;
}

int main(void)
{
    const double amount = 12.35;
    const double coins[] = {5, 2, 1, 0.5, 0.2, 0.1, 0.05, 0.02, 0.01};
    const int coin_count = sizeof coins / sizeof coins[0];

    display_composition(coins, coin_count, amount);
    //generate_graph_data(coins, coin_count, amount);

    return 0;
}
