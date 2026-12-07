#include <stdio.h>
#include <string.h>

int main(void) {
    char s[105];
    if (scanf("%100s", s) != 1) {
        return 0;
    }
    size_t len = strlen(s);
    for (size_t i = 0; i < len; i += 2) {
        for (size_t j = i + 2; j < len; j += 2) {
            if (*(s + j) < *(s + i)) {
                char tmp = *(s + i);
                *(s + i) = *(s + j);
                *(s + j) = tmp;
            }
        }
    }
    printf("%s\n", s);
    return 0;
}
