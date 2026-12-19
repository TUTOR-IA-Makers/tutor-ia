#include <stdio.h>

int binary_search(const int nums[], int esq, int dir, int target) {
    if (esq > dir) {
        return -1;
    }
    int meio = esq + (dir - esq) / 2;
    if (nums[meio] == target) {
        return meio;
    } else if (nums[meio] < target) {
        return binary_search(nums, meio + 1, dir, target);
    } else {
        return binary_search(nums, esq, meio - 1, target);
    }
}

int main(void) {
    int n, target;
    int nums[10005];
    if (scanf("%d", &n) != 1) {
        return 0;
    }
    for (int i = 0; i < n; i++) {
        if (scanf("%d", &nums[i]) != 1) {
            return 0;
        }
    }
    if (scanf("%d", &target) != 1) {
        return 0;
    }
    printf("%d\n", binary_search(nums, 0, n - 1, target));
    return 0;
}
