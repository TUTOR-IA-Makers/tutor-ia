#include <stdio.h>
#include <string.h>

int main(void) {
    int n;
    if (scanf("%d", &n) != 1) {
        return 0;
    }
    char palavra[105];
    for (int i = 0; i < n; i++) {
        if (scanf("%100s", palavra) != 1) {
            return 0;
        }
        size_t len = strlen(palavra);
        if (len > 10) {
            printf("%c%zu%c\n", palavra[0], len - 2, palavra[len - 1]);
        } else {
            printf("%s\n", palavra);
        }
    }
    return 0;
}
