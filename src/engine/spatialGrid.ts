export interface SpatialAABB {
  id: string;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  maxY?: number;
  blocksGate?: boolean;
  isRamp?: boolean;
}

/**
 * O(1) cell spatial hash grid so physics & camera raycasts never scan hundreds of world colliders per frame.
 */
export class SpatialHashGrid {
  private readonly cellSize: number;
  private readonly cells = new Map<string, SpatialAABB[]>();
  private readonly seen = new Set<SpatialAABB>();

  constructor(cellSize = 32) {
    this.cellSize = cellSize;
  }

  public clear(): void {
    this.cells.clear();
  }

  public insert(box: SpatialAABB): void {
    const x0 = Math.floor(box.minX / this.cellSize);
    const x1 = Math.floor(box.maxX / this.cellSize);
    const z0 = Math.floor(box.minZ / this.cellSize);
    const z1 = Math.floor(box.maxZ / this.cellSize);

    for (let cx = x0; cx <= x1; cx++) {
      for (let cz = z0; cz <= z1; cz++) {
        const key = `${cx},${cz}`;
        let list = this.cells.get(key);
        if (!list) {
          list = [];
          this.cells.set(key, list);
        }
        list.push(box);
      }
    }
  }

  public insertMany(boxes: SpatialAABB[]): void {
    for (const box of boxes) {
      this.insert(box);
    }
  }

  public queryRadius(x: number, z: number, radius: number, out: SpatialAABB[] = []): SpatialAABB[] {
    out.length = 0;
    this.seen.clear();
    const x0 = Math.floor((x - radius) / this.cellSize);
    const x1 = Math.floor((x + radius) / this.cellSize);
    const z0 = Math.floor((z - radius) / this.cellSize);
    const z1 = Math.floor((z + radius) / this.cellSize);

    for (let cx = x0; cx <= x1; cx++) {
      for (let cz = z0; cz <= z1; cz++) {
        const list = this.cells.get(`${cx},${cz}`);
        if (!list) continue;
        for (let i = 0; i < list.length; i++) {
          const item = list[i];
          if (!this.seen.has(item)) {
            this.seen.add(item);
            out.push(item);
          }
        }
      }
    }
    return out;
  }
}
