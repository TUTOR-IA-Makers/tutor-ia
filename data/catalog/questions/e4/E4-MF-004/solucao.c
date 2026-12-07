#include <stdio.h>

int find_delayed_arrival_time(int arrival_time, int delayed_time) {
    return (arrival_time + delayed_time) % 24;
}

int main(void) {
    int arrival_time, delayed_time;
    if (scanf("%d %d", &arrival_time, &delayed_time) != 2) {
        return 0;
    }
    printf("%d\n", find_delayed_arrival_time(arrival_time, delayed_time));
    return 0;
}
