-- ============================================================================
-- ESQUEMA ECONOMÍA DOMÉSTICA MULTI-USUARIO PARA SUPABASE (POSTGRESQL)
-- ============================================================================

-- 1. TABLA DE CATEGORÍAS (Incluye icono y color para el diseño circular)
CREATE TABLE categorias (
    id_categoria BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    user_id UUID DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE, -- NULL = categoría global del sistema
    nombre TEXT NOT NULL,
    icono TEXT NOT NULL,       -- Nombre del icono (ej. para Lucide React)
    color_hex TEXT NOT NULL    -- Color HEX para el círculo y el gráfico anillo
);

-- 2. TABLA DE SUBCATEGORÍAS
CREATE TABLE subcategorias (
    id_subcategoria BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    user_id UUID DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
    id_categoria BIGINT NOT NULL REFERENCES categorias(id_categoria) ON DELETE CASCADE,
    nombre TEXT NOT NULL
);

-- 3. TABLA DE COMERCIOS / LUGARES
CREATE TABLE comercios (
    id_comercio BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    user_id UUID NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
    nombre TEXT NOT NULL,
    tipo_ubicacion TEXT DEFAULT 'Físico' CHECK (tipo_ubicacion IN ('Físico', 'Internet', 'Domiciliado')),
    ciudad TEXT
);

-- 4. TABLA DE VEHÍCULOS PROPIOS
CREATE TABLE vehiculos (
    id_vehiculo BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    user_id UUID NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
    alias TEXT NOT NULL,
    matricula TEXT,
    modelo TEXT
);

-- 5. TABLA DE MÉTODOS DE PAGO / CUENTAS
CREATE TABLE metodos_pago (
    id_metodo BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    user_id UUID DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
    nombre TEXT NOT NULL
);

-- 6. TABLA DE FUENTES DE INGRESO
CREATE TABLE fuentes_ingreso (
    id_fuente BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    user_id UUID DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
    nombre TEXT NOT NULL
);

-- 7. TABLA PRINCIPAL DE GASTOS
CREATE TABLE gastos (
    id_gasto BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    user_id UUID NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
    fecha DATE NOT NULL DEFAULT CURRENT_DATE,
    importe NUMERIC(10, 2) NOT NULL,
    id_subcategoria BIGINT NOT NULL REFERENCES subcategorias(id_subcategoria),
    id_comercio BIGINT REFERENCES comercios(id_comercio) ON DELETE SET NULL,
    id_vehiculo BIGINT REFERENCES vehiculos(id_vehiculo) ON DELETE SET NULL,
    id_metodo BIGINT NOT NULL REFERENCES metodos_pago(id_metodo),
    es_gasto_fijo BOOLEAN DEFAULT FALSE,
    descripcion TEXT,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- 8. TABLA PRINCIPAL DE INGRESOS
CREATE TABLE ingresos (
    id_ingreso BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    user_id UUID NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
    fecha DATE NOT NULL DEFAULT CURRENT_DATE,
    importe NUMERIC(10, 2) NOT NULL,
    id_fuente BIGINT NOT NULL REFERENCES fuentes_ingreso(id_fuente),
    id_metodo BIGINT NOT NULL REFERENCES metodos_pago(id_metodo),
    es_ingreso_fijo BOOLEAN DEFAULT TRUE,
    descripcion TEXT,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- ============================================================================
-- SEGURIDAD MULTI-USUARIO: ROW LEVEL SECURITY (RLS)
-- Garantiza que cada usuario registrado solo vea y edite sus propios datos
-- ============================================================================

ALTER TABLE categorias ENABLE ROW LEVEL SECURITY;
ALTER TABLE subcategorias ENABLE ROW LEVEL SECURITY;
ALTER TABLE comercios ENABLE ROW LEVEL SECURITY;
ALTER TABLE vehiculos ENABLE ROW LEVEL SECURITY;
ALTER TABLE metodos_pago ENABLE ROW LEVEL SECURITY;
ALTER TABLE fuentes_ingreso ENABLE ROW LEVEL SECURITY;
ALTER TABLE gastos ENABLE ROW LEVEL SECURITY;
ALTER TABLE ingresos ENABLE ROW LEVEL SECURITY;

-- Políticas para catálogos base (Permiten ver los globales user_id IS NULL + los propios)
CREATE POLICY "Ver categorias globales y propias" ON categorias
    FOR SELECT USING (user_id IS NULL OR auth.uid() = user_id);
CREATE POLICY "Gestionar categorias propias" ON categorias
    FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Ver subcategorias globales y propias" ON subcategorias
    FOR SELECT USING (user_id IS NULL OR auth.uid() = user_id);
CREATE POLICY "Gestionar subcategorias propias" ON subcategorias
    FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Ver metodos globales y propios" ON metodos_pago
    FOR SELECT USING (user_id IS NULL OR auth.uid() = user_id);
CREATE POLICY "Gestionar metodos propios" ON metodos_pago
    FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Ver fuentes globales y propias" ON fuentes_ingreso
    FOR SELECT USING (user_id IS NULL OR auth.uid() = user_id);
CREATE POLICY "Gestionar fuentes propias" ON fuentes_ingreso
    FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

-- Políticas estrictas privadas por usuario (Comercios, Vehículos, Gastos, Ingresos)
CREATE POLICY "Privacidad total comercios" ON comercios
    FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Privacidad total vehiculos" ON vehiculos
    FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Privacidad total gastos" ON gastos
    FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Privacidad total ingresos" ON ingresos
    FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

-- ============================================================================
-- VISTA DE RESUMEN MENSUAL (Con security_invoker para respetar RLS)
-- ============================================================================

CREATE OR REPLACE VIEW resumen_ahorro_mensual WITH (security_invoker = true) AS
SELECT 
    meses.periodo AS mes,
    COALESCE(i.total_ingresos, 0) AS ingresos,
    COALESCE(g.total_gastos, 0) AS gastos,
    (COALESCE(i.total_ingresos, 0) - COALESCE(g.total_gastos, 0)) AS ahorro_neto,
    ROUND(
        ((COALESCE(i.total_ingresos, 0) - COALESCE(g.total_gastos, 0)) / NULLIF(i.total_ingresos, 0)) * 100, 
    2) AS porcentaje_ahorro
FROM (
    SELECT DISTINCT TO_CHAR(fecha, 'YYYY-MM') AS periodo FROM ingresos
    UNION
    SELECT DISTINCT TO_CHAR(fecha, 'YYYY-MM') AS periodo FROM gastos
) meses
LEFT JOIN (
    SELECT TO_CHAR(fecha, 'YYYY-MM') AS periodo, SUM(importe) AS total_ingresos
    FROM ingresos
    GROUP BY periodo
) i ON meses.periodo = i.periodo
LEFT JOIN (
    SELECT TO_CHAR(fecha, 'YYYY-MM') AS periodo, SUM(importe) AS total_gastos
    FROM gastos
    GROUP BY periodo
) g ON meses.periodo = g.periodo
ORDER BY meses.periodo DESC;

-- ============================================================================
-- DATOS BASE GLOBALES (Disponibles para todos los usuarios desde el día 1)
-- ============================================================================

INSERT INTO categorias (user_id, nombre, icono, color_hex) VALUES 
(NULL, 'Supermercado',      'shopping-cart', '#4A90E2'), -- Azul
(NULL, 'Suministros Hogar', 'zap',           '#f0f19dff'), -- Naranja/Amarillo
(NULL, 'Ocio y Cafeterías', 'ticket',        '#E883A8'), -- Rosa
(NULL, 'Restaurantes',      'utensils',      '#3F51B5'), -- Índigo
(NULL, 'Salud y Bienestar', 'heart-pulse',   '#7ED321'), -- Verde
(NULL, 'Compras y Ropa',    'shopping-bag',  '#9B51E0'), -- Morado
(NULL, 'Vehículos',         'car',           '#D0021B'), -- Rojo
(NULL, 'Transporte',        'bus',           '#EAB308'), -- Amarillo fuerte
(NULL, 'Vivienda y Fijos',  'home',          '#8B572A'), -- Marrón
(NULL, 'Regalos y Otros',   'gift',          '#FF6F61'); -- Coral

INSERT INTO subcategorias (user_id, id_categoria, nombre) VALUES 
-- Supermercado (1)
(NULL, 1, 'Supermercado'), (NULL, 1, 'Panadería'), (NULL, 1, 'Frutería'), (NULL, 1, 'Carnicería'), (NULL, 1, 'Almacén'),
-- Suministros (2)
(NULL, 2, 'Luz'), (NULL, 2, 'Gas'), (NULL, 2, 'Agua'), (NULL, 2, 'Basuras'), (NULL, 2, 'Internet y Móvil'),
-- Ocio (3)
(NULL, 3, 'Cafeterías y Desayunos'), (NULL, 3, 'Bares y Pubs'), (NULL, 3, 'Cine y Teatro'), (NULL, 3, 'Discotecas'),
-- Restaurantes (4)
(NULL, 4, 'Restaurantes'), (NULL, 4, 'Comida a domicilio'),
-- Salud (5)
(NULL, 5, 'Farmacia'), (NULL, 5, 'Médicos / Dentista'), (NULL, 5, 'Gimnasio'),
-- Compras (6)
(NULL, 6, 'Ropa y Calzado'), (NULL, 6, 'Compras Internet'), (NULL, 6, 'Electrónica y Hogar'),
-- Vehículo Propio (7)
(NULL, 7, 'Combustible'), (NULL, 7, 'Seguro Vehículo'), (NULL, 7, 'Impuesto Circulación'), (NULL, 7, 'Revisiones y Taller'),
-- Transporte (8)
(NULL, 8, 'Autobús / Metro'), (NULL, 8, 'Tren / AVE'), (NULL, 8, 'Avión'), (NULL, 8, 'Taxi / VTC'),
-- Vivienda (9)
(NULL, 9, 'Alquiler / Hipoteca'), (NULL, 9, 'Comunidad'), (NULL, 9, 'Seguros e Impuestos'),
-- Regalos (10)
(NULL, 10, 'Regalos'), (NULL, 10, 'Suscripciones');

INSERT INTO metodos_pago (user_id, nombre) VALUES 
(NULL, 'Tarjeta Débito'), (NULL, 'Tarjeta Crédito'), (NULL, 'Domiciliación Bancaria'), (NULL, 'Efectivo'), (NULL, 'Bizum');

INSERT INTO fuentes_ingreso (user_id, nombre) VALUES 
(NULL, 'Nómina / Salario'), (NULL, 'Pagas Extras'), (NULL, 'Ventas Segunda Mano'), (NULL, 'Reembolsos'), (NULL, 'Otros Ingresos');
