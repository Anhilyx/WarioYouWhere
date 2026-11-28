#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <time.h>

#define NB_COINS 8

void FindCombination(int coins[], int quantites[], int nb_coins,
    int index, int rest, int combination[], FILE *file, int *count) {
    if (index == nb_coins) {
        if (rest == 0) {
            (*count)++;
            fprintf(file, "Combination %d : ", *count);
            int first = 1;
            for (int i = 0; i < nb_coins; i++) {
                if (combination[i] > 0) {
                    if (!first) {fprintf(file, " + ");}
                    fprintf(file, "%dx%d", combination[i], coins[i]);
                    first = 0;
                }
            }
            fprintf(file, "\n");
        }
        return;
    }

    for (int nombre = 0; nombre <= quantites[index]; nombre++) {
        int valeur = nombre * coins[index];
        if (valeur > rest) {break;}
        combination[index] = nombre;
        FindCombination(coins, quantites, nb_coins, index + 1,
        rest - valeur, combination, file, count);
    }
    combination[index] = 0;
}


void copyFile(FILE *source, FILE *destination)
{
    char buffer[1024];
    size_t taille;
    rewind(source);
    while ((taille = fread(buffer, 1, sizeof(buffer), source)) > 0) {
        fwrite(buffer, 1, taille, destination);
    }
}

void measureComplexity(int coins[], int nb_coins,
    int searchedValue, int maxQuantity) {

    FILE *file = fopen("complexity.csv", "w");

    if (file == NULL) {
        perror("Error while creating complexity.csv");
        return;

    }
    fprintf(file, "quantity,time,combinations\n");

    for (int quantity = 1; quantity <= maxQuantity; quantity++) {

        int quantites[NB_COINS];
        for (int i = 0; i < nb_coins; i++) {
            quantites[i] = quantity;

        }

        int combination[NB_COINS] = {0};
        int count = 0;
        FILE *temp = fopen("complexity_temp.txt", "w");
        if (temp == NULL) {
            perror("Error while creating temporary file");
            fclose(file);
            return;
        }

        clock_t start = clock();
        FindCombination(coins, quantites, nb_coins, 0,
            searchedValue, combination, temp, &count);

        clock_t end = clock();
        double elapsed = (double)(end - start) / CLOCKS_PER_SEC;

        fclose(temp);
        remove("complexity_temp.txt");
        fprintf( file, "%d,%.9f,%d\n", quantity,
            elapsed, count);

        printf("Quantity: %d | Time: %.9f s | Combinations: %d\n",
            quantity, elapsed, count);
    }

    fclose(file);
    printf("\nComplexity data saved in complexity.csv\n");
}

int main(void){
    int coins[NB_COINS] = {1, 2, 5, 10, 20, 50, 100, 200};
    int quantites[NB_COINS] = {14, 3, 17, 4, 2, 21, 7, 3};
    int searchedValue;
    printf("Enter the value to search in cents : ");
    scanf("%d", &searchedValue);

    int combination[NB_COINS] = {0};

    FILE *temporaire = fopen("combinations_temp.txt", "w+");

    if (temporaire == NULL) {
        perror("Error while creating the temporary file");
        return EXIT_FAILURE;
    }

    int count = 0;
    clock_t start = clock();

    FindCombination(coins, quantites, NB_COINS, 0,
        searchedValue, combination, temporaire, &count);

    clock_t end = clock();
    double elapsed = (double)(end - start) / CLOCKS_PER_SEC;

    FILE *final = fopen("combinations.txt", "w");
    if (final == NULL) {
        perror("Error while creating the final file");
        fclose(temporaire);
        remove("combinations_temp.txt");
        return EXIT_FAILURE;
    }

    fprintf(final, "%d\n", count);

    copyFile(temporaire, final);
    fclose(temporaire);
    fclose(final);
    remove("combinations_temp.txt");

    printf(
        "\nSearch complete : %d combination founded, in %f seconds.\n",
        count,
        elapsed
    );
    printf("Results : combinations.txt\n");

    measureComplexity(
        coins,
        NB_COINS,
        searchedValue,
        20
    );

    return EXIT_SUCCESS;
}