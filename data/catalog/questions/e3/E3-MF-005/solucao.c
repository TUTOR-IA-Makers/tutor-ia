#include <stdio.h>
#include <string.h>

int main(void) {
    char n[25];
    (void)!scanf("%24s", n);
    printf("%s %s\n", n, strstr(n, "13") != NULL ? "es de Mala Suerte" : "NO es de Mala Suerte");
    return 0;
}
