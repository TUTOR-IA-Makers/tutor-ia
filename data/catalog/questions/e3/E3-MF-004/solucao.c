#include <stdio.h>
#include <string.h>

int main(void) {
    char jon[1005], medico[1005];
    (void)!scanf("%1004s %1004s", jon, medico);
    printf("%s\n", strlen(jon) >= strlen(medico) ? "go" : "no");
    return 0;
}
