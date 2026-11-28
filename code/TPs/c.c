#include <stdio.h>
#include <stdlib.h>

#define UNIT_TYPE long

// Values are in cents, to allow the usage of integers, for precision.
static UNIT_TYPE coins[] = { 50000, 20000, 10000, 5000, 2000, 1000, 500, 200, 100, 50, 20, 10, 5, 2, 1 };
static size_t coinsLength = sizeof(coins) / sizeof(coins[0]);
static UNIT_TYPE target = 1235;

size_t nExecutions = 0;

/**
 * @brief Allocates an array of size `coinsLength` and initializes it with zeros.
 * @return A pointer to the allocated array.
 */
UNIT_TYPE* emptyArray()
{
    UNIT_TYPE* arr = malloc(sizeof(UNIT_TYPE) * coinsLength);
    for (size_t i = 0; i < coinsLength; i++)
        arr[i] = 0;
    return arr;
}

/**
 * @brief Recursively finds the best combination of coins to reach the target amount.
 * @param coinIdx The index of the current coin being considered.
 * @param missing The remaining amount to reach the target.
 * @return A pointer to an array representing the count of each coin used, or NULL if
 */
UNIT_TYPE* recurse(size_t coinIdx, UNIT_TYPE missing)
{
    nExecutions++;

    // If we have reached the target amount, return an empty array
    if (missing == 0)
        return emptyArray();

    if (coinIdx >= coinsLength)
        return NULL; // If we have reached the end of the coins array, exit with an error

    // If the current coin value is greater than the missing amount, go to the next coin
    if (coins[coinIdx] > missing)
        return recurse(coinIdx + 1, missing);

    // Retrieve the best combination of coins that uses the current coin value
    UNIT_TYPE* coinsCount = recurse(coinIdx, missing - coins[coinIdx]);
    if (coinsCount != NULL) {
        coinsCount[coinIdx] = 1;
    }

    // Count how many coins are added in the current combination
    size_t nCoins = 0;
    if (coinsCount != NULL)
        for (size_t i = coinIdx; i < coinsLength; i++)
            nCoins += coinsCount[i];

    // Loop from `idx` to `idx + n`, to find all values that are do not divide the current coin value
    for (size_t i = coinIdx + 1; i < coinsLength; i++) {

        // If the main coin value is divisible by the current coin value, break the loop
        if (coins[coinIdx] % coins[i] == 0)
            break;

        // Else, recurse with the current coin count, to retrieve the best coin count that uses this coin value
        UNIT_TYPE* coinsCountNext = recurse(i, missing);
        if (coinsCountNext == NULL)
            continue;

        // Count how many coins are added in the current combination
        size_t nCoinsNext = 0;
        for (size_t j = i; j < coinsLength; j++)
            nCoinsNext += coinsCountNext[j];

        // If the current combination is better than the stored one, store it in its place
        if (nCoinsNext < nCoins || coinsCount == NULL) {
            free(coinsCount);
            coinsCount = coinsCountNext;
            nCoins = nCoinsNext;
        }
        else
            free(coinsCountNext);
    }

    return coinsCount;
}

/**
 * @brief Prints the count of each coin used to reach the target amount.
 * @param coinsCount A pointer to an array representing the count of each coin used.
 */
void print(UNIT_TYPE* coinsCount)
{
    for (size_t i = 0; i * 3 < coinsLength; i++) {
        printf("|  ");
        for (size_t j = i * 3; j < i * 3 + 3 && j < coinsLength; j++) {
            if (coinsCount[j] == 0)
                printf("  - x ");
            else
                printf("  %ld x ", coinsCount[j]);
            for (size_t k = 0; k < i; k++)
                printf(" ");
            printf("%ld  |", coins[j]);
        }
        printf("  <<<  ");
        for (size_t j = 0; j < i; j++) {
            if (coins[j * 3] < 1000)
                break;
            printf(" ");
        }
        printf("%.2f€\n", (float)coins[i * 3] / 100.0);
    }
}

/**
 * @brief The main function of the program. It calls the recursive function to find the best combination of coins and prints the result.
 * @param argc The number of command-line arguments.
 * @param argv The array of command-line arguments.
 * @return 0 if the program executed successfully, 1 if no solution was found.
 */
int main(int argc, char **argv)
{
    UNIT_TYPE* coinsCount = recurse(0, target);
    if (coinsCount == NULL) {
        printf("No solution found!\n");
        return 1;
    }

    printf("Done in %zu executions.\n", nExecutions);
    print(coinsCount);

    free(coinsCount);
    return 0;
}