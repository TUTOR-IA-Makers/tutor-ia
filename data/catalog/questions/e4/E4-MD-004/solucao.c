#include <stdio.h>

void subsets(const int nums[], int n, int idx, int atual[], int tam_atual) {
    if (idx == n) {
        for (int i = 0; i < tam_atual; i++) {
            if (i > 0) {
                printf(" ");
            }
            printf("%d", atual[i]);
        }
        printf("\n");
        return;
    }
    subsets(nums, n, idx + 1, atual, tam_atual);
    atual[tam_atual] = nums[idx];
    subsets(nums, n, idx + 1, atual, tam_atual + 1);
}

int main(void) {
    int n;
    int nums[15], atual[15];
    if (scanf("%d", &n) != 1) {
        return 0;
    }
    for (int i = 0; i < n; i++) {
        if (scanf("%d", &nums[i]) != 1) {
            return 0;
        }
    }
    subsets(nums, n, 0, atual, 0);
    return 0;
}
