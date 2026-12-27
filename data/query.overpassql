[out:json][timeout:90][bbox:53.9005,27.5580,53.9115,27.5790];
(
 way[highway]; way[building]; relation[building]; way["building:part"];
 way[natural=water]; relation[natural=water]; way[waterway];
 way[leisure~"park|garden|pitch"]; relation[leisure=park]; way[landuse~"grass|forest"]; way[natural=wood];
 node[highway~"traffic_signals|crossing|stop|give_way|street_lamp"]; node[natural=tree]; way[natural=tree_row];
 relation[type=restriction]; way[railway=tram]; node[historic]; way[historic]; node[traffic_sign];
);
out body geom;
