#include <stdio.h>

void trocar(int *a, int *b) {
    int tmp = *a;
    *a = *b;
    *b = tmp;
}

void permute(int nums[], int inicio, int n) {
    if (inicio == n) {
        for (int i = 0; i < n; i++) {
            if (i > 0) {
                printf(" ");
            }
            printf("%d", nums[i]);
        }
        printf("\n");
        return;
    }
    for (int i = inicio; i < n; i++) {
        trocar(&nums[inicio], &nums[i]);
        permute(nums, inicio + 1, n);
        trocar(&nums[inicio], &nums[i]);
    }
}

int main(void) {
    int n;
    int nums[10];
    if (scanf("%d", &n) != 1) {
        return 0;
    }
    for (int i = 0; i < n; i++) {
        if (scanf("%d", &nums[i]) != 1) {
            return 0;
        }
    }
    permute(nums, 0, n);
    return 0;
}
