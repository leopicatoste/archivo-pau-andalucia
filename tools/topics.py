"""
Taxonomía de temas por asignatura para etiquetar ejercicios.

Cada tema: id -> (etiqueta, [patrones]). Los patrones son expresiones regulares
sobre texto normalizado (minúsculas, sin tildes). Se anclan al inicio de palabra.
"""
import re

TOPICS = {
    "matematicas": {
        "limites": ("Límites y continuidad", [r"limite", r"l'?hopital", r"indetermina", r"continu", r"discontinu"]),
        "derivadas": ("Derivadas y derivabilidad", [r"derivad", r"derivable", r"recta tangente", r"tangente a la grafica", r"recta normal"]),
        "estudio": ("Estudio de funciones", [r"asintota", r"monotonia", r"crecimiento", r"decrecimiento", r"concavidad", r"inflexion", r"extremos relativos", r"represent", r"esboza"]),
        "optimizacion": ("Optimización", [r"optimiz", r"dimensiones", r"maxim[ao] (area|volumen|beneficio)", r"minim[ao] (coste|distancia|area)", r"sea maxim", r"sea minim"]),
        "teoremas": ("Teoremas (Bolzano, Rolle, TVM)", [r"bolzano", r"rolle", r"valor medio", r"teorema de"]),
        "integrales": ("Integrales y áreas", [r"integral", r"primitiva", r"recinto", r"area de la region", r"area encerrada", r"integra"]),
        "matrices": ("Matrices", [r"matri[zc]", r"inversa", r"traspuesta", r"ecuacion matricial"]),
        "determinantes": ("Determinantes", [r"determinante"]),
        "sistemas": ("Sistemas de ecuaciones", [r"sistema", r"discut", r"compatible", r"incompatible", r"rouche", r"cramer"]),
        "geometria": ("Geometría en el espacio", [r"plano", r"recta", r"vector", r"perpendicular", r"paralel", r"simetric", r"proyeccion", r"coplanar", r"producto (vectorial|mixto)", r"tetraedro", r"distancia"]),
        "probabilidad": ("Probabilidad", [r"probabilidad", r"bayes", r"suceso", r"al azar", r"urna"]),
        "distribuciones": ("Binomial y normal", [r"binomial", r"normal", r"tipifica", r"n ?\(\d"]),
    },
    "matematicas_aplicadas": {
        "matrices": ("Matrices y sistemas", [r"matri[zc]", r"inversa", r"ecuacion matricial", r"sistema de ecuaciones"]),
        "plineal": ("Programación lineal", [r"programacion lineal", r"region factible", r"restriccion", r"funcion objetivo", r"vertice", r"inecuacion"]),
        "funciones": ("Funciones y derivadas", [r"funcion", r"derivad", r"continu", r"monotonia", r"crecimiento", r"extremo", r"asintota", r"maximo", r"minimo", r"beneficio"]),
        "integrales": ("Integrales", [r"integral", r"primitiva", r"area"]),
        "probabilidad": ("Probabilidad", [r"probabilidad", r"bayes", r"suceso", r"al azar"]),
        "muestreo": ("Muestreo e intervalos", [r"muestr", r"intervalo de confianza", r"nivel de confianza", r"error maximo", r"tamano"]),
        "contraste": ("Contraste de hipótesis", [r"contraste", r"hipotesis", r"significacion", r"region critica"]),
    },
    "fisica": {
        "gravitacion": ("Campo gravitatorio", [r"gravit", r"satelite", r"orbita", r"planeta", r"kepler", r"peso"]),
        "electrico": ("Campo eléctrico", [r"campo electrico", r"carga", r"potencial electrico", r"coulomb", r"electrostat", r"condensador"]),
        "magnetico": ("Campo magnético", [r"campo magnetico", r"magnetic", r"lorentz", r"espira", r"solenoide", r"conductor", r"corriente"]),
        "induccion": ("Inducción electromagnética", [r"induccion", r"inducid", r"faraday", r"lenz", r"flujo magnetico", r"alternador"]),
        "ondas": ("Vibraciones y ondas", [r"onda", r"oscila", r"armonic", r"muelle", r"resorte", r"pendulo", r"sonido", r"sonor", r"decibel", r"longitud de onda"]),
        "optica": ("Óptica", [r"optic", r"lente", r"espejo", r"refraccion", r"refract", r"reflexion", r"snell", r"dioptr", r"prisma", r"angulo limite", r"focal"]),
        "moderna": ("Física cuántica y relatividad", [r"fotoelectric", r"foton", r"de broglie", r"relativ", r"dilatacion", r"incertidumbre", r"cuantic", r"planck", r"trabajo de extraccion"]),
        "nuclear": ("Física nuclear", [r"nuclear", r"radiactiv", r"desintegracion", r"semivida", r"semidesintegracion", r"fision", r"fusion", r"nucleo", r"isotopo", r"actividad"]),
    },
    "quimica": {
        "atomo": ("Estructura atómica y tabla periódica", [r"configuracion electronica", r"numeros cuanticos", r"orbital", r"electronegatividad", r"energia de ionizacion", r"radio (atomico|ionico)", r"afinidad electronica", r"periodo", r"grupo"]),
        "enlace": ("Enlace químico", [r"enlace", r"trepev", r"hibridacion", r"geometria", r"polaridad", r"polar", r"fuerzas intermoleculares", r"lewis", r"covalente", r"ionico", r"metalico"]),
        "formulacion": ("Formulación", [r"formule", r"nombre los siguientes", r"formulacion"]),
        "termo": ("Termoquímica y espontaneidad", [r"entalpia", r"entropia", r"gibbs", r"espontane", r"hess", r"combustion", r"exotermic", r"endotermic"]),
        "cinetica": ("Cinética", [r"velocidad de reaccion", r"cinetic", r"orden de reaccion", r"catalizador", r"energia de activacion", r"ecuacion de velocidad"]),
        "equilibrio": ("Equilibrio químico", [r"equilibrio", r"kc", r"kp", r"le chatelier", r"grado de disociacion"]),
        "solubilidad": ("Solubilidad", [r"solubilidad", r"kps", r"precipit"]),
        "acidobase": ("Ácido-base", [r"acido", r"basic", r"ph", r"hidrolisis", r"neutraliz", r"valoracion", r"reguladora", r"ka\b", r"kb\b"]),
        "redox": ("Redox y electroquímica", [r"oxidacion", r"reduccion", r"redox", r"ion-electron", r"potencial", r"pila", r"electrolisis", r"oxidante", r"reductor", r"faraday"]),
        "organica": ("Química orgánica", [r"organic", r"isomer", r"alcohol", r"alqueno", r"alquino", r"ester", r"adicion", r"sustitucion", r"eliminacion", r"polimer", r"aldehido", r"cetona", r"amina", r"carboxilico"]),
    },
    "biologia": {
        "biomoleculas": ("Bioelementos y biomoléculas", [r"glucido", r"lipido", r"proteina", r"aminoacido", r"monosacarido", r"polisacarido", r"disacarido", r"acido graso", r"vitamina", r"enlace (peptidico|glucosidico|o-glucosidico)", r"sales minerales", r"agua"]),
        "enzimas": ("Enzimas", [r"enzima", r"inhibi", r"centro activo", r"coenzima", r"michaelis"]),
        "celula": ("La célula", [r"membrana", r"organulo", r"mitocondria", r"cloroplasto", r"ribosoma", r"reticulo", r"golgi", r"lisosoma", r"citoesqueleto", r"procariot", r"eucariot", r"pared celular", r"vacuola"]),
        "division": ("División celular", [r"mitosis", r"meiosis", r"ciclo celular", r"cromosoma", r"interfase", r"profase", r"anafase", r"metafase"]),
        "metabolismo": ("Metabolismo", [r"metabol", r"glucolisis", r"krebs", r"fosforilacion", r"fotosintesis", r"respiracion", r"fermentacion", r"calvin", r"atp", r"catabol", r"anabol", r"beta-oxidacion", r"quimiosintesis"]),
        "mendel": ("Genética mendeliana", [r"mendel", r"herencia", r"genotipo", r"fenotipo", r"alelo", r"cruza", r"dominante", r"recesiv", r"ligad", r"hemofilia", r"daltonismo", r"descendencia"]),
        "molecular": ("Genética molecular", [r"adn", r"arn", r"replicacion", r"transcripcion", r"traduccion", r"codigo genetico", r"mutacion", r"codon"]),
        "microbiologia": ("Microbiología", [r"virus", r"bacteri", r"microorganismo", r"hongo", r"protozoo", r"ciclo litico", r"lisogenic", r"prion", r"levadura"]),
        "inmunologia": ("Inmunología", [r"inmun", r"anticuerpo", r"antigeno", r"linfocito", r"vacuna", r"suero", r"alergia", r"sida", r"vih", r"autoinmun", r"fagocit"]),
        "biotecnologia": ("Biotecnología", [r"biotecnolog", r"ingenieria genetica", r"transgenic", r"clonacion", r"pcr", r"celulas madre", r"crispr", r"restriccion"]),
    },
    "historia_espana": {
        "antigua": ("Prehistoria e Hispania romana", [r"prehistori", r"neolitic", r"paleolitic", r"iber", r"celta", r"colonizac", r"romaniz", r"hispania", r"visigod"]),
        "alandalus": ("Al-Ándalus", [r"al-andalus", r"al andalus", r"emirato", r"califato", r"taifa", r"almoravid", r"almohad", r"nazari", r"musulman"]),
        "medieval": ("Reinos cristianos medievales", [r"reconquista", r"repoblacion", r"reinos cristianos", r"corona de aragon", r"mesta", r"camino de santiago", r"cortes medievales"]),
        "rrcc": ("Reyes Católicos y América", [r"reyes catolicos", r"america", r"colon", r"descubrimiento", r"conquista de granada", r"1492"]),
        "austrias": ("Los Austrias", [r"austria", r"carlos i\b", r"carlos v\b", r"felipe ii\b", r"felipe iii\b", r"felipe iv\b", r"carlos ii\b", r"valido", r"olivares", r"morisco", r"comuner", r"germania"]),
        "borbones": ("Siglo XVIII: Borbones e Ilustración", [r"borbon", r"guerra de sucesion", r"nueva planta", r"ilustracion", r"despotismo", r"carlos iii", r"felipe v\b"]),
        "crisis": ("Crisis del Antiguo Régimen (1808-1833)", [r"guerra de la independencia", r"cortes de cadiz", r"1812", r"fernando vii", r"trienio", r"absolutismo", r"emancipacion"]),
        "isabelii": ("Isabel II y el liberalismo", [r"isabel ii", r"moderad", r"progresista", r"desamortiz", r"carlis", r"mendizabal", r"espartero", r"narvaez", r"regencia"]),
        "sexenio": ("Sexenio democrático", [r"sexenio", r"1868", r"gloriosa", r"amadeo", r"primera republica", r"1873", r"constitucion de 1869"]),
        "restauracion": ("Restauración y 1898", [r"restauracion", r"canovas", r"turno", r"caciquismo", r"alfonso xii", r"alfonso xiii", r"1898", r"desastre", r"regeneracion", r"sagasta", r"constitucion de 1876", r"semana tragica"]),
        "xix_sociedad": ("Economía y sociedad del s. XIX", [r"industrializ", r"ferrocarril", r"movimiento obrero", r"anarquis", r"socialis", r"burguesia"]),
        "primo": ("Dictadura de Primo de Rivera", [r"primo de rivera"]),
        "republica": ("Segunda República", [r"segunda republica", r"ii republica", r"1931", r"bienio", r"frente popular", r"azana", r"constitucion de 1931"]),
        "guerracivil": ("Guerra Civil", [r"guerra civil", r"1936", r"sublevad", r"bando republicano", r"bando nacional"]),
        "franquismo": ("Franquismo", [r"franquis", r"franco\b", r"autarquia", r"desarrollismo", r"plan de estabilizacion", r"1959", r"dictadura franquista"]),
        "transicion": ("Transición y democracia", [r"transicion", r"constitucion de 1978", r"suarez", r"ucd", r"1977", r"1978", r"23-f", r"democracia", r"union europea", r"cee"]),
    },
    "historia_filosofia": {
        "platon": ("Platón", [r"platon"]), "aristoteles": ("Aristóteles", [r"aristotel"]),
        "agustin": ("San Agustín", [r"agustin"]), "aquino": ("Tomás de Aquino", [r"aquino", r"santo tomas"]),
        "ockham": ("Ockham", [r"ockham"]), "descartes": ("Descartes", [r"descartes", r"cartesian"]),
        "hume": ("Hume", [r"hume"]), "locke": ("Locke", [r"locke"]), "rousseau": ("Rousseau", [r"rousseau"]),
        "kant": ("Kant", [r"kant"]), "marx": ("Marx", [r"marx"]), "nietzsche": ("Nietzsche", [r"nietzsche"]),
        "mill": ("Mill", [r"stuart mill", r"\bmill\b"]), "ortega": ("Ortega y Gasset", [r"ortega"]),
        "arendt": ("Arendt", [r"arendt"]), "zambrano": ("María Zambrano", [r"zambrano"]),
        "wittgenstein": ("Wittgenstein", [r"wittgenstein"]), "beauvoir": ("Beauvoir / Sartre", [r"beauvoir", r"sartre"]),
        "habermas": ("Habermas", [r"habermas"]),
    },
    "lengua_castellana": {
        "comprension": ("Comprensión y resumen", [r"tema", r"resum", r"organizacion de las ideas", r"estructura", r"ideas", r"intencion comunicativa"]),
        "comentario": ("Comentario crítico / argumentación", [r"comentario critico", r"valoracion critica", r"opinion", r"argument", r"texto argumentativo"]),
        "sintaxis": ("Sintaxis", [r"sintactic", r"subordinad", r"oracion", r"coordinad", r"funcion sintactica"]),
        "lexico": ("Léxico y morfología", [r"morfolog", r"lexema", r"formacion de palabras", r"sinonim", r"antonim", r"categoria gramatical", r"significado", r"mecanismos de cohesion", r"cohesion"]),
        "noventayocho": ("Modernismo y 98", [r"modernism", r"generacion del 98", r"unamuno", r"baroja", r"azorin", r"ruben dario", r"antonio machado", r"machado"]),
        "veintisiete": ("Novecentismo, vanguardias y 27", [r"novecentis", r"vanguardi", r"generacion del 27", r"lorca", r"cernuda", r"alberti", r"aleixandre", r"guillen", r"salinas", r"juan ramon"]),
        "poesia": ("Poesía desde 1939", [r"poesia", r"hernandez", r"poesia social", r"novisimos", r"poesia de la experiencia"]),
        "novela": ("Novela desde 1939", [r"novela", r"cela", r"delibes", r"martin gaite", r"laforet", r"martin santos", r"narrativa"]),
        "teatro": ("Teatro del s. XX", [r"teatro", r"valle-inclan", r"valle inclan", r"buero", r"esperpento", r"sastre", r"mihura"]),
        "hispano": ("Narrativa hispanoamericana", [r"hispanoamerican", r"realismo magico", r"garcia marquez", r"cortazar", r"borges", r"vargas llosa", r"rulfo"]),
    },
    "geografia": {
        "relieve": ("Relieve", [r"relieve", r"unidades morfoestructurales", r"cordillera", r"meseta", r"litolog", r"roquedo", r"costa"]),
        "clima": ("Clima", [r"clima", r"temperatura", r"precipitacion", r"climograma", r"isobara", r"borrasca", r"anticiclon", r"mapa del tiempo"]),
        "vegetacion": ("Vegetación y suelos", [r"vegetacion", r"bosque", r"suelo", r"paisaje vegetal", r"biogeograf"]),
        "hidrografia": ("Hidrografía", [r"rio", r"cuenca", r"hidrograf", r"vertiente", r"embalse", r"agua"]),
        "medioambiente": ("Medio ambiente", [r"medio ambiente", r"ambiental", r"contaminacion", r"espacios naturales", r"parque nacional", r"sostenib", r"cambio climatico"]),
        "poblacion": ("Población", [r"poblacion", r"demograf", r"natalidad", r"mortalidad", r"piramide", r"migracion", r"inmigra", r"envejecimiento"]),
        "urbano": ("Espacio urbano", [r"urban", r"ciudad", r"plano", r"ensanche", r"casco historico"]),
        "rural": ("Espacio rural y agrario", [r"rural", r"agrari", r"agricola", r"agricultura", r"ganader", r"regadio", r"pac\b", r"pesca"]),
        "industria": ("Industria y energía", [r"industri", r"energia", r"reconversion"]),
        "servicios": ("Servicios, turismo y transporte", [r"turis", r"transporte", r"servicio", r"comercio", r"terciari"]),
        "territorio": ("Organización territorial y UE", [r"comunidades autonomas", r"organizacion territorial", r"provincia", r"union europea", r"desequilibrios"]),
    },
    "historia_arte": {
        "grecia": ("Arte griego", [r"grieg", r"partenon", r"fidias", r"praxiteles", r"policleto", r"helenis", r"dorico", r"jonico"]),
        "roma": ("Arte romano", [r"roman[oa]\b", r"panteon", r"coliseo", r"acueducto", r"ara pacis"]),
        "islam": ("Arte hispanomusulmán", [r"islam", r"musulman", r"mezquita", r"alhambra", r"hispanomusulman", r"mudejar"]),
        "romanico": ("Románico", [r"romanic"]), "gotico": ("Gótico", [r"gotic", r"catedral"]),
        "renacimiento": ("Renacimiento", [r"renacimiento", r"renacentista", r"miguel angel", r"brunelleschi", r"leonardo", r"rafael", r"tiziano", r"el greco", r"bramante"]),
        "barroco": ("Barroco", [r"barroc", r"bernini", r"borromini", r"caravaggio", r"rubens", r"rembrandt", r"velazquez", r"murillo", r"zurbaran", r"ribera", r"gregorio fernandez"]),
        "xviii_xix": ("Neoclasicismo, Goya y s. XIX", [r"neoclasic", r"goya", r"romanticismo", r"realismo", r"canova", r"david", r"delacroix", r"courbet"]),
        "impresionismo": ("Impresionismo y postimpresionismo", [r"impresionis", r"monet", r"renoir", r"degas", r"cezanne", r"van gogh", r"gauguin", r"rodin"]),
        "vanguardias": ("Vanguardias", [r"vanguardia", r"cubis", r"picasso", r"fauvis", r"expresionis", r"surrealis", r"dali", r"miro", r"futuris", r"abstracc", r"kandinsky"]),
        "arquitectura_xx": ("Arquitectura s. XIX-XX", [r"modernismo", r"gaudi", r"le corbusier", r"wright", r"mies", r"bauhaus", r"hierro", r"funcionalismo"]),
    },
}

_COMPILED = {}


def compiled(subject):
    if subject not in _COMPILED:
        t = TOPICS.get(subject)
        _COMPILED[subject] = None if not t else {
            k: (lbl, [re.compile(r"(?<![a-z])" + p) for p in pats]) for k, (lbl, pats) in t.items()}
    return _COMPILED[subject]


def tag(subject, text_norm, max_topics=2):
    """Devuelve ids de tema ordenados por relevancia."""
    c = compiled(subject)
    if not c or not text_norm:
        return []
    scores = {}
    for k, (_, rxs) in c.items():
        n = sum(len(r.findall(text_norm)) for r in rxs)
        if n:
            scores[k] = n
    if not scores:
        return []
    top = max(scores.values())
    ranked = sorted(scores, key=lambda k: -scores[k])
    return [k for k in ranked if scores[k] >= max(1, top * 0.5)][:max_topics]


def labels(subject):
    t = TOPICS.get(subject) or {}
    return [[k, v[0], v[1]] for k, v in t.items()]
